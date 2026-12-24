-- Connections (/dashboard/connections, 2026-12-24): each app's platforms, links and logins.
--
-- private.connections holds one row per login or project. App, platform and the names of its
-- secrets are readable; everything else (link, login, notes, plain values) is encrypted by the
-- app. Each password or key is its own row in private.connection_secrets (kind 'value') and
-- leaves only through connection_value_open, which writes to private.connection_log in the same
-- call: a value can't be read without a trace. All tables are private; the functions require the
-- write key. No DELETE anywhere: replaced and removed values are wiped.

create table private.connections (
  id uuid primary key,
  app text not null check (length(app) between 1 and 60),
  platform text not null check (length(platform) between 1 and 60),
  sealed text check (length(sealed) <= 100000),
  source text unique,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  removed_at timestamptz,
  check ((removed_at is null) = (sealed is not null))
);

create table private.connection_log (
  seq bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null check (action in ('view', 'copy', 'add', 'edit', 'remove')),
  connection uuid not null,
  app text not null,
  platform text not null,
  label text
);

alter table private.connections enable row level security;
alter table private.connection_log enable row level security;
revoke all on private.connections, private.connection_log from public, anon, authenticated;

alter table private.connection_secrets
  add column connection uuid references private.connections (id),
  add column position integer not null default 0,
  add column plan jsonb,
  add column plan_applied_at timestamptz,
  add constraint connection_secrets_value_owner check ((kind = 'value') = (connection is not null));
create index connection_secrets_connection on private.connection_secrets (connection) where removed_at is null;

comment on table private.connections is 'Platforms, links and logins per app. Details encrypted by the app; passwords and keys are in private.connection_secrets.';
comment on table private.connection_log is 'Who viewed, copied, added, changed or removed what in Connections. Never holds a value.';
comment on column private.connection_secrets.plan is 'For a sheet: which cells become which connection. Cell positions and labels only, never values.';

create function private.connection_caller(write_key text, p_actor text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_actor is null or length(p_actor) not between 1 and 200 then
    raise exception 'actor required' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.connection_caller(text, text) from public, anon, authenticated;

create function public.connections_all(write_key text)
returns table (id uuid, app text, platform text, sealed text, secrets jsonb, source text, version integer, updated_at timestamptz, updated_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.connection_caller(write_key, 'read');
  return query
    select c.id, c.app, c.platform, c.sealed,
      coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label) order by s.position)
        from private.connection_secrets s where s.connection = c.id and s.removed_at is null), '[]'::jsonb),
      c.source, c.version, c.updated_at, c.updated_by
    from private.connections c where c.removed_at is null order by c.app, c.platform, c.updated_at, c.id;
end;
$$;

-- p_version 0 adds the connection; otherwise it must be the current version. p_secrets is the full
-- list, in order: [{ id, label, sealed }], sealed null keeps the stored value. One that isn't
-- listed any more is wiped. Returns the new version, or null when nothing was written.
create function public.connection_save(write_key text, p_id uuid, p_version integer, p_app text, p_platform text, p_sealed text, p_secrets jsonb, p_source text, p_actor text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v integer;
  n integer;
begin
  perform private.connection_caller(write_key, p_actor);
  if p_sealed is null or p_sealed not like 'v1.%' or p_secrets is null or jsonb_typeof(p_secrets) <> 'array' or jsonb_array_length(p_secrets) > 60 then
    raise exception 'bad connection' using errcode = '22023';
  end if;
  if p_version = 0 then
    insert into private.connections (id, app, platform, sealed, source, updated_by)
    values (p_id, p_app, p_platform, p_sealed, p_source, p_actor)
    on conflict do nothing returning version into v;
  else
    update private.connections c
       set app = p_app, platform = p_platform, sealed = p_sealed, version = c.version + 1, updated_at = now(), updated_by = p_actor
     where c.id = p_id and c.version = p_version and c.removed_at is null
    returning c.version into v;
  end if;
  if v is null then
    return null;
  end if;

  update private.connection_secrets s
     set sealed = null, removed_at = now(), removed_by = p_actor
   where s.connection = p_id and s.removed_at is null
     and not exists (select 1 from jsonb_array_elements(p_secrets) x where (x ->> 'id')::uuid = s.id);
  update private.connection_secrets s
     set label = x.label, position = x.n, sealed = coalesce(x.sealed, s.sealed),
         added_at = case when x.sealed is null then s.added_at else now() end,
         added_by = case when x.sealed is null then s.added_by else p_actor end
    from (select (e ->> 'id')::uuid as id, e ->> 'label' as label, e ->> 'sealed' as sealed, o::integer as n
            from jsonb_array_elements(p_secrets) with ordinality t(e, o)) x
   where s.id = x.id and s.connection = p_id and s.removed_at is null;
  insert into private.connection_secrets (id, kind, label, sealed, connection, position, added_by)
  select (e ->> 'id')::uuid, 'value', e ->> 'label', e ->> 'sealed', p_id, o::integer, p_actor
    from jsonb_array_elements(p_secrets) with ordinality t(e, o)
   where e ->> 'sealed' is not null
  on conflict (id) do nothing;
  -- Every listed secret must now belong to this connection; otherwise nothing at all is saved.
  select count(*) into n from private.connection_secrets s
    join jsonb_array_elements(p_secrets) x on (x ->> 'id')::uuid = s.id
   where s.connection = p_id and s.removed_at is null;
  if n <> jsonb_array_length(p_secrets) then
    raise exception 'unknown secret' using errcode = '22023';
  end if;

  insert into private.connection_log (actor, action, connection, app, platform)
  values (p_actor, case when p_version = 0 then 'add' else 'edit' end, p_id, p_app, p_platform);
  return v;
end;
$$;

create function public.connection_remove(write_key text, p_id uuid, p_version integer, p_actor text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  c private.connections;
begin
  perform private.connection_caller(write_key, p_actor);
  update private.connections x set sealed = null, removed_at = now(), updated_at = now(), updated_by = p_actor
   where x.id = p_id and x.version = p_version and x.removed_at is null returning x.* into c;
  if c.id is null then
    return false;
  end if;
  update private.connection_secrets s set sealed = null, removed_at = now(), removed_by = p_actor
   where s.connection = p_id and s.removed_at is null;
  insert into private.connection_log (actor, action, connection, app, platform) values (p_actor, 'remove', p_id, c.app, c.platform);
  return true;
end;
$$;

-- The only way a stored value leaves the database. The log entry is part of the same transaction.
create function public.connection_value_open(write_key text, p_connection uuid, p_secret uuid, p_how text, p_actor text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  perform private.connection_caller(write_key, p_actor);
  if p_how is null or p_how not in ('view', 'copy') then
    raise exception 'bad request' using errcode = '22023';
  end if;
  select s.sealed, s.label, c.app, c.platform into r
    from private.connection_secrets s join private.connections c on c.id = s.connection
   where s.id = p_secret and s.connection = p_connection and s.kind = 'value' and s.removed_at is null and c.removed_at is null;
  if not found then
    return null;
  end if;
  insert into private.connection_log (actor, action, connection, app, platform, label) values (p_actor, p_how, p_connection, r.app, r.platform, r.label);
  return r.sealed;
end;
$$;

create function public.connection_log_recent(write_key text)
returns table (at timestamptz, actor text, action text, app text, platform text, label text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.connection_caller(write_key, 'read');
  return query select l.at, l.actor, l.action, l.app, l.platform, l.label from private.connection_log l order by l.seq desc limit 100;
end;
$$;

-- Sheets whose plan hasn't been carried out yet.
create function public.connection_sheet_plans(write_key text)
returns table (id uuid, name text, plan jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.connection_caller(write_key, 'read');
  return query select s.id, s.label, s.plan from private.connection_secrets s
   where s.kind = 'sheet' and s.removed_at is null and s.plan is not null and s.plan_applied_at is null;
end;
$$;

create function public.connection_sheet_plan_done(write_key text, p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.connection_caller(write_key, 'read');
  update private.connection_secrets s set plan_applied_at = now() where s.id = p_id and s.kind = 'sheet';
end;
$$;

revoke all on function public.connections_all(text) from public;
revoke all on function public.connection_save(text, uuid, integer, text, text, text, jsonb, text, text) from public;
revoke all on function public.connection_remove(text, uuid, integer, text) from public;
revoke all on function public.connection_value_open(text, uuid, uuid, text, text) from public;
revoke all on function public.connection_log_recent(text) from public;
revoke all on function public.connection_sheet_plans(text) from public;
revoke all on function public.connection_sheet_plan_done(text, uuid) from public;
grant execute on function public.connections_all(text) to anon, authenticated;
grant execute on function public.connection_save(text, uuid, integer, text, text, text, jsonb, text, text) to anon, authenticated;
grant execute on function public.connection_remove(text, uuid, integer, text) to anon, authenticated;
grant execute on function public.connection_value_open(text, uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.connection_log_recent(text) to anon, authenticated;
grant execute on function public.connection_sheet_plans(text) to anon, authenticated;
grant execute on function public.connection_sheet_plan_done(text, uuid) to anon, authenticated;
