-- Change requests: one row per change that goes through the release pipeline (founder's request, 2026-12-26).
--
-- Private like the plans: read and written only by the server with the write key. `data` holds the
-- stages, test results, decision and history; its shape is in src/lib/releases/model.ts. The number
-- people see is CHG-<id>.
create table private.releases (
  id integer generated always as identity primary key,
  app text not null check (app ~ '^[a-z]{1,30}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index releases_app on private.releases (app, id desc);
alter table private.releases enable row level security;
revoke all on private.releases from public, anon, authenticated;

-- The latest p_limit changes of each app, newest first.
create function public.release_list(write_key text, p_limit integer)
returns table (id integer, app text, data jsonb, version integer, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select r.id, r.app, r.data, r.version, r.created_at, r.updated_at
      from (select x.*, row_number() over (partition by x.app order by x.id desc) as n from private.releases x) r
     where r.n <= least(greatest(p_limit, 1), 200)
     order by r.id desc;
end;
$$;

create function public.release_get(write_key text, p_id integer)
returns table (id integer, app text, data jsonb, version integer, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select r.id, r.app, r.data, r.version, r.created_at, r.updated_at from private.releases r where r.id = p_id;
end;
$$;

-- p_id null adds a change and returns its number. Otherwise replaces the data and returns the number,
-- or null when the change isn't at p_version any more.
create function public.release_save(write_key text, p_id integer, p_app text, p_data jsonb, p_version integer)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_id is null then
    insert into private.releases (app, data) values (p_app, p_data) returning releases.id into n;
  else
    update private.releases r
       set data = p_data, version = r.version + 1, updated_at = now()
     where r.id = p_id and r.app = p_app and r.version = p_version
    returning r.id into n;
  end if;
  return n;
end;
$$;

-- The hosting key per app that lets the portal switch which version is live. Encrypted by the site before
-- it gets here (src/lib/connections/vault.ts); only its last characters are readable.
create table private.release_keys (
  app text primary key check (app ~ '^[a-z]{1,30}$'),
  sealed text not null check (length(sealed) between 20 and 2000),
  last4 text not null check (length(last4) = 4),
  project_id text not null check (project_id ~ '^prj_[A-Za-z0-9]{10,60}$'),
  team_id text check (team_id ~ '^team_[A-Za-z0-9]{10,60}$'),
  updated_at timestamptz not null default now(),
  updated_by text not null check (length(updated_by) between 1 and 200)
);
alter table private.release_keys enable row level security;
revoke all on private.release_keys from public, anon, authenticated;

create function public.release_keys(write_key text)
returns table (app text, sealed text, last4 text, project_id text, team_id text, updated_at timestamptz, updated_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select k.app, k.sealed, k.last4, k.project_id, k.team_id, k.updated_at, k.updated_by from private.release_keys k;
end;
$$;

create function public.release_key_set(write_key text, p_app text, p_sealed text, p_last4 text, p_project text, p_team text, p_actor text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.release_keys (app, sealed, last4, project_id, team_id, updated_by)
  values (p_app, p_sealed, p_last4, p_project, p_team, p_actor)
  on conflict (app) do update set sealed = excluded.sealed, last4 = excluded.last4, project_id = excluded.project_id,
    team_id = excluded.team_id, updated_at = now(), updated_by = excluded.updated_by;
end;
$$;

revoke all on function public.release_keys(text) from public;
revoke all on function public.release_key_set(text, text, text, text, text, text, text) from public;
grant execute on function public.release_keys(text) to anon, authenticated;
grant execute on function public.release_key_set(text, text, text, text, text, text, text) to anon, authenticated;
revoke all on function public.release_list(text, integer) from public;
revoke all on function public.release_get(text, integer) from public;
revoke all on function public.release_save(text, integer, text, jsonb, integer) from public;
grant execute on function public.release_list(text, integer) to anon, authenticated;
grant execute on function public.release_get(text, integer) to anon, authenticated;
grant execute on function public.release_save(text, integer, text, jsonb, integer) to anon, authenticated;
