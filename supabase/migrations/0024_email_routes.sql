-- The emails that reach the founder, and where each one goes (founder's request, 2026-12-27).
--
-- An address typed in the portal is a new row in private.email_routes; the newest row per kind is the
-- setting and the rest is its history. No row means the sender's own setting still decides. `kind` is
-- '<app>:<id>'; this site's own kinds ('hub:…') are listed in src/lib/emails/kinds.ts, the other apps
-- list theirs in private.email_kinds. private.email_sent counts emails per day and holds nothing else.
--
-- Addresses here are the founder's own, never a user's. Adds only; changes nothing.

create table private.email_routes (
  id bigint generated always as identity primary key,
  kind text not null check (kind ~ '^[a-z]{1,20}:[a-z0-9-]{1,60}$'),
  recipients text[] not null check (cardinality(recipients) <= 5),
  changed_at timestamptz not null default now(),
  changed_by text not null check (length(changed_by) between 1 and 200)
);
create index email_routes_kind on private.email_routes (kind, id desc);

create table private.email_kinds (
  kind text primary key check (kind ~ '^[a-z]{1,20}:[a-z0-9-]{1,60}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 4000),
  listed boolean not null default true,
  listed_at timestamptz not null default now()
);

create table private.email_sent (
  kind text not null,
  day date not null,
  n integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (kind, day)
);

-- One key per app, made by that app. Only its SHA-256 is kept.
create table private.email_app_keys (
  app text primary key check (app ~ '^[a-z]{1,20}$'),
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  added_at timestamptz not null default now()
);

alter table private.email_routes enable row level security;
alter table private.email_kinds enable row level security;
alter table private.email_sent enable row level security;
alter table private.email_app_keys enable row level security;
revoke all on private.email_routes, private.email_kinds, private.email_sent, private.email_app_keys from public, anon, authenticated;

create function public.email_read(write_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'data', k.data) order by k.kind) from private.email_kinds k where k.listed), '[]'::jsonb),
    'routes', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'to', to_jsonb(r.recipients), 'version', r.id, 'at', r.changed_at))
      from (select distinct on (x.kind) x.* from private.email_routes x order by x.kind, x.id desc) r), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(to_jsonb(s)) from (
      select e.kind, coalesce(sum(e.n) filter (where e.day > today - 7), 0) as week, coalesce(sum(e.n) filter (where e.day > today - 30), 0) as month, max(e.last_at) as last
        from private.email_sent e group by e.kind) s), '[]'::jsonb),
    'since', (select min(e.day) from private.email_sent e));
end;
$$;

-- Null when someone else changed it since the page was opened.
create function public.email_route_set(write_key text, p_kind text, p_to text[], p_version bigint, p_actor text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('email_route:' || p_kind));
  if coalesce((select max(r.id) from private.email_routes r where r.kind = p_kind), 0) <> p_version then
    return null;
  end if;
  insert into private.email_routes (kind, recipients, changed_by) values (p_kind, p_to, p_actor) returning id into v;
  return v;
end;
$$;

create function public.email_count(write_key text, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.email_sent as s (kind, day) values (p_kind, (now() at time zone 'Asia/Kolkata')::date)
  on conflict (kind, day) do update set n = s.n + 1, last_at = clock_timestamp();
end;
$$;

-- An app replaces its own list. Null when the key belongs to no app.
create function public.email_app_list(write_key text, p_sha256 text, p_emails jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare v_app text;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select k.app into v_app from private.email_app_keys k where k.sha256 = p_sha256;
  if v_app is null then
    return null;
  end if;
  update private.email_kinds set listed = false where split_part(kind, ':', 1) = v_app;
  insert into private.email_kinds as k (kind, data)
    select v_app || ':' || (e ->> 'id'), e - 'id' from jsonb_array_elements(p_emails) e
  on conflict (kind) do update set data = excluded.data, listed = true, listed_at = clock_timestamp();
  return v_app;
end;
$$;

-- Where one of an app's emails goes. Counted when it goes to anyone. Null: unknown key; "to" null: not on its list.
create function public.email_app_send(write_key text, p_sha256 text, p_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_app text;
  v_kind text;
  v_to jsonb;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select k.app into v_app from private.email_app_keys k where k.sha256 = p_sha256;
  if v_app is null then
    return null;
  end if;
  v_kind := v_app || ':' || p_id;
  select coalesce((select to_jsonb(r.recipients) from private.email_routes r where r.kind = v_kind order by r.id desc limit 1), k.data -> 'to')
    into v_to from private.email_kinds k where k.kind = v_kind and k.listed and not k.data ? 'fixed';
  if jsonb_array_length(v_to) > 0 then
    perform public.email_count(write_key, v_kind);
  end if;
  return jsonb_build_object('app', v_app, 'to', v_to);
end;
$$;

revoke all on function public.email_read(text) from public;
revoke all on function public.email_route_set(text, text, text[], bigint, text) from public;
revoke all on function public.email_count(text, text) from public;
revoke all on function public.email_app_list(text, text, jsonb) from public;
revoke all on function public.email_app_send(text, text, text) from public;
grant execute on function public.email_read(text) to anon, authenticated;
grant execute on function public.email_route_set(text, text, text[], bigint, text) to anon, authenticated;
grant execute on function public.email_count(text, text) to anon, authenticated;
grant execute on function public.email_app_list(text, text, jsonb) to anon, authenticated;
grant execute on function public.email_app_send(text, text, text) to anon, authenticated;
