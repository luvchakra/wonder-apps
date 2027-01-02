-- Finances on the portal (/dashboard/finances, 2027-01-02): money paid, received and expected, per app.
--
-- finance_entries: one row per transaction or expected cost, with a running number that is never used twice.
-- finance_revisions: every version of every entry, who and when. Nothing is ever removed: a wrong entry is cancelled.
-- finance_files: the bills. finance_locks: up to which day the books are closed; the newest row counts.
-- Everything is private and needs the write key.

create table private.finance_entries (
  id uuid primary key,
  no integer not null unique check (no > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 12000
    and data->>'state' in ('planned', 'paid', 'cancelled') and data->>'date' ~ '^\d{4}-\d{2}-\d{2}$'),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text not null check (length(updated_by) between 1 and 200)
);

create table private.finance_revisions (
  seq bigint generated always as identity primary key,
  entry uuid not null,
  no integer not null,
  version integer not null,
  data jsonb not null,
  actor text not null,
  at timestamptz not null default now()
);
create index finance_revisions_entry on private.finance_revisions (entry, version);

create table private.finance_files (
  id uuid primary key,
  entry uuid not null references private.finance_entries (id),
  name text not null check (length(name) between 1 and 160),
  type text not null check (type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  data text not null check (length(data) between 1 and 4200000),
  added_at timestamptz not null default now(),
  added_by text not null check (length(added_by) between 1 and 200),
  -- A file added by mistake is hidden, not erased.
  hidden_at timestamptz,
  hidden_by text
);
create index finance_files_entry on private.finance_files (entry);

create table private.finance_locks (
  seq bigint generated always as identity primary key,
  locked_to date,
  actor text not null check (length(actor) between 1 and 200),
  at timestamptz not null default now()
);

alter table private.finance_entries enable row level security;
alter table private.finance_revisions enable row level security;
alter table private.finance_files enable row level security;
alter table private.finance_locks enable row level security;
revoke all on private.finance_entries, private.finance_revisions, private.finance_files, private.finance_locks from public, anon, authenticated;

comment on table private.finance_entries is 'Money paid, received and expected, per app. Private. Written only through public.finance_* with the write key.';
comment on table private.finance_revisions is 'Every version of every finance entry: who, when, content.';
comment on table private.finance_files is 'Bills and receipts, base64. Private.';
comment on table private.finance_locks is 'Until which day the books are closed. The newest row counts.';

create function private.finance_keep_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.finance_revisions (entry, no, version, data, actor) values (new.id, new.no, new.version, new.data, new.updated_by);
  return new;
end;
$$;
revoke all on function private.finance_keep_revision() from public, anon, authenticated;
create trigger finance_entries_revision after insert or update on private.finance_entries
  for each row execute function private.finance_keep_revision();

create function public.finance_read(write_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'entries', coalesce((select jsonb_agg(to_jsonb(e) order by e.no) from private.finance_entries e), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'entry', f.entry, 'name', f.name, 'type', f.type, 'added_at', f.added_at, 'added_by', f.added_by) order by f.added_at)
                         from private.finance_files f where f.hidden_at is null), '[]'::jsonb),
    'locked_to', (select l.locked_to from private.finance_locks l order by l.seq desc limit 1));
end;
$$;

-- p_entry null: every change, for the accountant's file.
create function public.finance_history(write_key text, p_entry uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'changes', coalesce((select jsonb_agg(to_jsonb(r) order by r.seq) from private.finance_revisions r where p_entry is null or r.entry = p_entry), '[]'::jsonb),
    'locks', coalesce((select jsonb_agg(to_jsonb(l) order by l.seq) from private.finance_locks l where p_entry is null), '[]'::jsonb));
end;
$$;

-- p_version 0 adds the entry. p_next adds the next one of a repeating cost in the same step.
-- Returns {version, no}, or null when the entry isn't at p_version any more.
create function public.finance_save(write_key text, p_id uuid, p_data jsonb, p_version integer, p_actor text, p_next_id uuid, p_next jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  closed date;
  old jsonb;
  saved private.finance_entries;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  -- One save at a time, so numbers have no gaps and a period can't be closed in between.
  lock table private.finance_entries in share row exclusive mode;
  select l.locked_to into closed from private.finance_locks l order by l.seq desc limit 1;
  select e.data into old from private.finance_entries e where e.id = p_id;
  if (old->>'state' <> 'planned' and (old->>'date')::date <= closed) or (p_data->>'state' <> 'planned' and (p_data->>'date')::date <= closed) then
    raise exception 'period closed' using errcode = '55000';
  end if;
  if p_version = 0 then
    insert into private.finance_entries (id, no, data, updated_by)
    select p_id, coalesce(max(e.no), 0) + 1, p_data, p_actor from private.finance_entries e
    on conflict (id) do nothing
    returning * into saved;
  else
    update private.finance_entries e
       set data = p_data, version = e.version + 1, updated_at = now(), updated_by = p_actor
     where e.id = p_id and e.version = p_version
    returning * into saved;
  end if;
  if saved.id is null then
    return null;
  end if;
  if p_next is not null then
    insert into private.finance_entries (id, no, data, updated_by)
    select p_next_id, max(e.no) + 1, p_next, p_actor from private.finance_entries e;
  end if;
  return jsonb_build_object('version', saved.version, 'no', saved.no);
end;
$$;

-- p_day null opens everything again. Every closing and opening is kept.
create function public.finance_lock(write_key text, p_day date, p_actor text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  lock table private.finance_entries in share row exclusive mode;
  insert into private.finance_locks (locked_to, actor) values (p_day, p_actor);
end;
$$;

create function public.finance_file_add(write_key text, p_id uuid, p_entry uuid, p_name text, p_type text, p_data text, p_actor text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.finance_files (id, entry, name, type, data, added_by) values (p_id, p_entry, p_name, p_type, p_data, p_actor);
end;
$$;

create function public.finance_file_hide(write_key text, p_id uuid, p_actor text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update private.finance_files f set hidden_at = now(), hidden_by = p_actor where f.id = p_id and f.hidden_at is null;
end;
$$;

create function public.finance_file_get(write_key text, p_id uuid) returns table (name text, type text, data text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select f.name, f.type, f.data from private.finance_files f where f.id = p_id;
end;
$$;

revoke all on function public.finance_read(text) from public;
revoke all on function public.finance_history(text, uuid) from public;
revoke all on function public.finance_save(text, uuid, jsonb, integer, text, uuid, jsonb) from public;
revoke all on function public.finance_lock(text, date, text) from public;
revoke all on function public.finance_file_add(text, uuid, uuid, text, text, text, text) from public;
revoke all on function public.finance_file_hide(text, uuid, text) from public;
revoke all on function public.finance_file_get(text, uuid) from public;
grant execute on function public.finance_read(text) to anon, authenticated;
grant execute on function public.finance_history(text, uuid) to anon, authenticated;
grant execute on function public.finance_save(text, uuid, jsonb, integer, text, uuid, jsonb) to anon, authenticated;
grant execute on function public.finance_lock(text, date, text) to anon, authenticated;
grant execute on function public.finance_file_add(text, uuid, uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.finance_file_hide(text, uuid, text) to anon, authenticated;
grant execute on function public.finance_file_get(text, uuid) to anon, authenticated;
