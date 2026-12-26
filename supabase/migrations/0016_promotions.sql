-- Promotional email from the portal (/dashboard/promotions, 2026-12-27).
--
-- One mailbox sends for every app; each app has its own sender name, logo and colour. Three kinds of
-- record, told apart by id: 'mailbox' (address, daily limit and the password, encrypted by the site
-- before it gets here), 'brand-<app>' and 'email-<id>' (the wording).
--
-- Who was written to is never stored as an address. The functions below turn an address into a
-- keyed hash and keep only that: enough to never write twice, to respect a "no thanks" and to hold
-- the daily limit, and useless for writing to anyone. Everything is private and needs the write key.
-- Nothing is ever removed.

create table private.promo_records (
  id text primary key check (id ~ '^(mailbox|brand-[a-z]{2,20}|email-[a-z0-9-]{1,40})$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 400000),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null check (length(updated_by) between 1 and 200)
);

create table private.promo_revisions (
  seq bigint generated always as identity primary key,
  id text not null,
  version integer not null,
  data jsonb not null,
  actor text not null,
  at timestamptz not null default now()
);
create index promo_revisions_record on private.promo_revisions (id, version);

create table private.promo_salt (
  one boolean primary key default true check (one),
  salt text not null
);
insert into private.promo_salt (salt) values (gen_random_uuid()::text || gen_random_uuid()::text);

create table private.promo_sends (
  id bigint generated always as identity primary key,
  email_id text not null,
  app text not null check (app ~ '^[a-z]{2,20}$'),
  recipient text not null check (recipient ~ '^[0-9a-f]{64}$'),
  -- 'sending' that never finished and 'unknown' both count as sent: a second copy is worse than a missing one.
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed', 'unknown')),
  actor text not null check (length(actor) between 1 and 200),
  at timestamptz not null default now()
);
create unique index promo_sends_once on private.promo_sends (email_id, recipient) where status <> 'failed';
create index promo_sends_recipient on private.promo_sends (recipient, app);
create index promo_sends_at on private.promo_sends (at);

create table private.promo_no_contact (
  recipient text primary key check (recipient ~ '^[0-9a-f]{64}$'),
  actor text not null check (length(actor) between 1 and 200),
  at timestamptz not null default now()
);

alter table private.promo_records enable row level security;
alter table private.promo_revisions enable row level security;
alter table private.promo_salt enable row level security;
alter table private.promo_sends enable row level security;
alter table private.promo_no_contact enable row level security;
revoke all on private.promo_records, private.promo_revisions, private.promo_salt, private.promo_sends, private.promo_no_contact from public, anon, authenticated;

comment on table private.promo_records is 'Promotional email: the shared mailbox (password encrypted), each app''s branding, and the wording. Private.';
comment on table private.promo_revisions is 'Every version of every promotional record: who, when, content without the mailbox password.';
comment on table private.promo_sends is 'One row per promotional email: which wording, which app, a keyed hash of the recipient, the result. Never an address.';
comment on table private.promo_no_contact is 'Keyed hashes of addresses that must never be written to again, for any app.';

create function private.promo_keep_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.promo_revisions (id, version, data, actor) values (new.id, new.version, new.data - 'sealed', new.updated_by);
  return new;
end;
$$;
revoke all on function private.promo_keep_revision() from public, anon, authenticated;
create trigger promo_records_revision after insert or update on private.promo_records
  for each row execute function private.promo_keep_revision();

create function private.promo_hash(p_address text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(s.salt || lower(btrim(p_address)), 'UTF8')), 'hex') from private.promo_salt s;
$$;
revoke all on function private.promo_hash(text) from public, anon, authenticated;

create function public.promo_read(write_key text)
returns table (id text, data jsonb, version integer, updated_at timestamptz, updated_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select r.id, r.data, r.version, r.updated_at, r.updated_by from private.promo_records r order by r.id;
end;
$$;

-- Merges p_patch into the record's top-level fields. p_version 0 creates it.
-- Returns the new version, or null when the record isn't at p_version any more.
create function public.promo_save(write_key text, p_id text, p_patch jsonb, p_version integer, p_actor text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'bad patch' using errcode = '22023';
  end if;
  if p_version = 0 then
    insert into private.promo_records (id, data, updated_by) values (p_id, p_patch, p_actor)
    on conflict (id) do nothing
    returning version into v;
  else
    update private.promo_records r
       set data = r.data || p_patch, version = r.version + 1, updated_at = now(), updated_by = p_actor
     where r.id = p_id and r.version = p_version
    returning r.version into v;
  end if;
  return v;
end;
$$;

-- Reserves one send, before anything leaves. outcome: 'ok' (send_id is set), 'no_contact',
-- 'already' (this wording went to them), 'enough' (they have had p_per_person from this app) or 'limit'.
create function public.promo_claim(write_key text, p_email_id text, p_app text, p_address text, p_daily integer, p_per_person integer, p_actor text)
returns table (outcome text, send_id bigint)
language plpgsql security definer set search_path = '' as $$
declare
  h text;
  n bigint;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_address is null or length(btrim(p_address)) not between 3 and 254 or p_daily is null or p_per_person is null then
    raise exception 'bad claim' using errcode = '22023';
  end if;
  -- One at a time, so two open pages can't pass the limit together.
  perform pg_advisory_xact_lock(hashtext('private.promo_sends'));
  h := private.promo_hash(p_address);
  if exists (select 1 from private.promo_no_contact c where c.recipient = h) then
    return query select 'no_contact'::text, null::bigint; return;
  end if;
  if exists (select 1 from private.promo_sends s where s.recipient = h and s.email_id = p_email_id and s.status <> 'failed') then
    return query select 'already'::text, null::bigint; return;
  end if;
  if (select count(*) from private.promo_sends s where s.recipient = h and s.app = p_app and s.status <> 'failed') >= p_per_person then
    return query select 'enough'::text, null::bigint; return;
  end if;
  if (select count(*) from private.promo_sends s where s.at > now() - interval '24 hours' and s.status <> 'failed') >= p_daily then
    return query select 'limit'::text, null::bigint; return;
  end if;
  insert into private.promo_sends (email_id, app, recipient, actor) values (p_email_id, p_app, h, p_actor) returning private.promo_sends.id into n;
  return query select 'ok'::text, n;
end;
$$;

create function public.promo_finish(write_key text, p_id bigint, p_status text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update private.promo_sends s set status = p_status where s.id = p_id and s.status = 'sending';
end;
$$;

-- Adds addresses to the "never write again" list; returns how many were new.
create function public.promo_no_contact_add(write_key text, p_addresses text[], p_actor text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.promo_no_contact (recipient, actor)
  select distinct private.promo_hash(a), p_actor from unnest(p_addresses) a
  on conflict (recipient) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- What went out, per wording and day (India time), and the counts the page shows.
create function public.promo_history(write_key text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'last24h', (select count(*) from private.promo_sends s where s.at > now() - interval '24 hours' and s.status <> 'failed'),
    'noContact', (select count(*) from private.promo_no_contact),
    'days', coalesce((
      select jsonb_agg(d) from (
        select to_char(s.at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, s.app, s.email_id as "emailId",
               count(*) filter (where s.status = 'sent') as sent,
               count(*) filter (where s.status = 'failed') as failed,
               count(*) filter (where s.status in ('unknown', 'sending')) as unsure
          from private.promo_sends s
         group by 1, 2, 3 order by 1 desc, 2, 3 limit 100
      ) d), '[]'::jsonb));
end;
$$;

revoke all on function public.promo_read(text) from public;
revoke all on function public.promo_save(text, text, jsonb, integer, text) from public;
revoke all on function public.promo_claim(text, text, text, text, integer, integer, text) from public;
revoke all on function public.promo_finish(text, bigint, text) from public;
revoke all on function public.promo_no_contact_add(text, text[], text) from public;
revoke all on function public.promo_history(text) from public;
grant execute on function public.promo_read(text) to anon, authenticated;
grant execute on function public.promo_save(text, text, jsonb, integer, text) to anon, authenticated;
grant execute on function public.promo_claim(text, text, text, text, integer, integer, text) to anon, authenticated;
grant execute on function public.promo_finish(text, bigint, text) to anon, authenticated;
grant execute on function public.promo_no_contact_add(text, text[], text) to anon, authenticated;
grant execute on function public.promo_history(text) to anon, authenticated;
