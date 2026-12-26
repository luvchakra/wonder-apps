-- Marketing on the portal (/dashboard/marketing, 2026-12-27): YouTube and Instagram per app.
--
-- marketing_records, told apart by id: 'controls' (the rules every post follows), 'plan' (the overall plan's text),
-- 'account-<platform>-<app>' (the channel and its limits), 'activity-<id>' (done and planned work) and
-- 'key-<platform>[-<app>]' (a read-only key, encrypted by the site before it gets here).
-- marketing_days and marketing_posts hold public counts only: never who watched, liked or commented.
-- Everything is private and needs the write key. Nothing is ever removed.

create table private.marketing_records (
  id text primary key check (id ~ '^(controls|plan|account-(youtube|instagram)-[a-z]{2,20}|activity-[a-z0-9-]{1,40}|key-youtube|key-instagram-[a-z]{2,20})$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 40000),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null check (length(updated_by) between 1 and 200)
);

create table private.marketing_revisions (
  seq bigint generated always as identity primary key,
  id text not null,
  version integer not null,
  data jsonb not null,
  actor text not null,
  at timestamptz not null default now()
);
create index marketing_revisions_record on private.marketing_revisions (id, version);

-- One row per channel and day (India time); the last good reading of a day wins.
create table private.marketing_days (
  app text not null check (app ~ '^[a-z]{2,20}$'),
  platform text not null check (platform in ('youtube', 'instagram')),
  day date not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000),
  at timestamptz not null default now(),
  primary key (app, platform, day)
);

-- The latest numbers of each video or post.
create table private.marketing_posts (
  app text not null check (app ~ '^[a-z]{2,20}$'),
  platform text not null check (platform in ('youtube', 'instagram')),
  post_id text not null check (length(post_id) between 1 and 60),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 4000),
  at timestamptz not null default now(),
  primary key (app, platform, post_id)
);

-- How the last try to read each channel went, so a failure is shown instead of old numbers passing as new.
create table private.marketing_readings (
  app text not null check (app ~ '^[a-z]{2,20}$'),
  platform text not null check (platform in ('youtube', 'instagram')),
  at timestamptz not null default now(),
  ok_at timestamptz,
  problem text check (length(problem) <= 300),
  primary key (app, platform)
);

alter table private.marketing_records enable row level security;
alter table private.marketing_revisions enable row level security;
alter table private.marketing_days enable row level security;
alter table private.marketing_posts enable row level security;
alter table private.marketing_readings enable row level security;
revoke all on private.marketing_records, private.marketing_revisions, private.marketing_days, private.marketing_posts, private.marketing_readings from public, anon, authenticated;

comment on table private.marketing_records is 'Marketing: posting rules, channels, activities and encrypted read-only keys. Private.';
comment on table private.marketing_revisions is 'Every version of every marketing record: who, when, content without any key.';
comment on table private.marketing_days is 'Public counts per channel and day. Never anything about a person.';
comment on table private.marketing_posts is 'Latest public counts per video or post. Never anything about a person.';
comment on table private.marketing_readings is 'How the last reading of each channel went.';

create function private.marketing_keep_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.marketing_revisions (id, version, data, actor) values (new.id, new.version, new.data - 'sealed', new.updated_by);
  return new;
end;
$$;
revoke all on function private.marketing_keep_revision() from public, anon, authenticated;
create trigger marketing_records_revision after insert or update on private.marketing_records
  for each row execute function private.marketing_keep_revision();

create function public.marketing_read(write_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'records', coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from private.marketing_records r), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from private.marketing_days d where d.day > current_date - 200), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(to_jsonb(p)) from private.marketing_posts p), '[]'::jsonb),
    'readings', coalesce((select jsonb_agg(to_jsonb(g)) from private.marketing_readings g), '[]'::jsonb));
end;
$$;

-- Merges p_patch into the record's top-level fields. p_version 0 creates it.
-- Returns the new version, or null when the record isn't at p_version any more.
create function public.marketing_save(write_key text, p_id text, p_patch jsonb, p_version integer, p_actor text)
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
    insert into private.marketing_records (id, data, updated_by) values (p_id, p_patch, p_actor)
    on conflict (id) do nothing
    returning version into v;
  else
    update private.marketing_records r
       set data = r.data || p_patch, version = r.version + 1, updated_at = now(), updated_by = p_actor
     where r.id = p_id and r.version = p_version
    returning r.version into v;
  end if;
  return v;
end;
$$;

-- Stores one reading. With p_problem set, only the problem is noted and the last good numbers stay.
create function public.marketing_store(write_key text, p_app text, p_platform text, p_day date, p_totals jsonb, p_posts jsonb, p_problem text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.marketing_readings as g (app, platform, at, ok_at, problem)
  values (p_app, p_platform, now(), case when p_problem is null then now() end, p_problem)
  on conflict (app, platform) do update set at = now(), ok_at = coalesce(excluded.ok_at, g.ok_at), problem = excluded.problem;
  if p_problem is not null then
    return;
  end if;
  insert into private.marketing_posts (app, platform, post_id, data)
  select p_app, p_platform, x->>'id', x - 'id' from jsonb_array_elements(p_posts) x
  on conflict (app, platform, post_id) do update set data = excluded.data, at = now();
  insert into private.marketing_days (app, platform, day, data) values (p_app, p_platform, p_day, p_totals)
  on conflict (app, platform, day) do update set data = excluded.data, at = now();
end;
$$;

revoke all on function public.marketing_read(text) from public;
revoke all on function public.marketing_save(text, text, jsonb, integer, text) from public;
revoke all on function public.marketing_store(text, text, text, date, jsonb, jsonb, text) from public;
grant execute on function public.marketing_read(text) to anon, authenticated;
grant execute on function public.marketing_save(text, text, jsonb, integer, text) to anon, authenticated;
grant execute on function public.marketing_store(text, text, text, date, jsonb, jsonb, text) to anon, authenticated;
