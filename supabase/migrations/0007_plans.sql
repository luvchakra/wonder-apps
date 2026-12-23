-- The founder's plans on the private dashboard (/dashboard/plans, 2026-12-23).
--
-- Go-live and go-to-market plans, tasks, decisions, draft messages, prices and research. The
-- repository is public, so none of the content is ever committed: it is loaded with the import
-- on the page. Both tables are private; the functions below require the write key (the
-- 'progress' row of private.write_keys), like the dashboard's and the careers key's.
--
-- Every change keeps the full record in private.plan_revisions, so nothing is lost by an edit.
-- A save names the version it was based on; if the record has moved on since, nothing is
-- written and the function returns null. No DELETE anywhere.

create table private.plan_records (
  collection text not null check (collection ~ '^[a-z]{1,30}$'),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  imported boolean not null default false,
  primary key (collection, id)
);

create table private.plan_revisions (
  seq bigint generated always as identity primary key,
  collection text not null,
  id text not null,
  version integer not null,
  data jsonb not null,
  actor text not null,
  at timestamptz not null default now()
);
create index plan_revisions_record on private.plan_revisions (collection, id, version);

alter table private.plan_records enable row level security;
alter table private.plan_revisions enable row level security;

comment on table private.plan_records is 'The founder''s plans, one JSON record per row. Private. The site reads and writes it only through public.plan_* with the write key.';
comment on table private.plan_revisions is 'Every version of every plan record: who, when, full content.';

create function private.plan_keep_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.plan_revisions (collection, id, version, data, actor)
  values (new.collection, new.id, new.version, new.data, new.updated_by);
  return new;
end;
$$;
revoke all on function private.plan_keep_revision() from public, anon, authenticated;
create trigger plan_records_revision after insert or update on private.plan_records
  for each row execute function private.plan_keep_revision();

create function public.plan_records_all(write_key text)
returns table (collection text, id text, data jsonb, version integer, updated_at timestamptz, updated_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select r.collection, r.id, r.data, r.version, r.updated_at, r.updated_by
    from private.plan_records r order by r.collection, r.id;
end;
$$;

-- Merges p_patch into the record's top-level fields. p_version 0 creates the record.
-- Returns the new version, or null when the record isn't at p_version any more.
create function public.plan_record_save(write_key text, p_collection text, p_id text, p_patch jsonb, p_version integer, p_actor text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_actor is null or length(p_actor) not between 1 and 200 then
    raise exception 'actor required' using errcode = '22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'bad patch' using errcode = '22023';
  end if;
  if p_version = 0 then
    insert into private.plan_records (collection, id, data, updated_by)
    values (p_collection, p_id, p_patch, p_actor)
    on conflict (collection, id) do nothing
    returning version into v;
  else
    update private.plan_records r
       set data = r.data || p_patch, version = r.version + 1, updated_at = now(), updated_by = p_actor, imported = false
     where r.collection = p_collection and r.id = p_id and r.version = p_version
    returning r.version into v;
  end if;
  return v;
end;
$$;

-- p_records: [{ collection, id, data }]. Adds what is missing, refreshes records nobody has
-- edited since they were imported, and never touches an edited one. All or nothing.
create function public.plan_records_import(write_key text, p_records jsonb, p_actor text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_total integer;
  n_added integer;
  n_refreshed integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_actor is null or length(p_actor) not between 1 and 200 then
    raise exception 'actor required' using errcode = '22023';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) not between 1 and 2000 then
    raise exception 'bad import' using errcode = '22023';
  end if;
  n_total := jsonb_array_length(p_records);

  update private.plan_records r
     set data = x.data, version = r.version + 1, updated_at = now(), updated_by = p_actor
    from jsonb_to_recordset(p_records) as x(collection text, id text, data jsonb)
   where r.collection = x.collection and r.id = x.id and r.imported and r.data is distinct from x.data;
  get diagnostics n_refreshed = row_count;

  insert into private.plan_records (collection, id, data, updated_by, imported)
  select x.collection, x.id, x.data, p_actor, true
    from jsonb_to_recordset(p_records) as x(collection text, id text, data jsonb)
  on conflict (collection, id) do nothing;
  get diagnostics n_added = row_count;

  return jsonb_build_object('added', n_added, 'refreshed', n_refreshed, 'kept', n_total - n_added - n_refreshed);
end;
$$;

revoke all on function public.plan_records_all(text) from public;
revoke all on function public.plan_record_save(text, text, text, jsonb, integer, text) from public;
revoke all on function public.plan_records_import(text, jsonb, text) from public;
grant execute on function public.plan_records_all(text) to anon, authenticated;
grant execute on function public.plan_record_save(text, text, text, jsonb, integer, text) to anon, authenticated;
grant execute on function public.plan_records_import(text, jsonb, text) to anon, authenticated;
