-- Investor material on the private dashboard (/dashboard/pitch, 2026-12-24).
--
-- One JSON document per app (slides, written material, model inputs, data-room checklist) plus
-- 'company' for the answers every deck shares, and the pictures the decks use. The repository is
-- public, so none of the content is ever committed. Private: the functions below need the write
-- key. A save names the version it was based on, every version is kept, and nothing is deleted.

create table private.pitch_packs (
  id text primary key check (id ~ '^[a-z]{2,20}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 400000),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null check (length(updated_by) between 1 and 200)
);

create table private.pitch_revisions (
  seq bigint generated always as identity primary key,
  id text not null,
  version integer not null,
  data jsonb not null,
  actor text not null,
  at timestamptz not null default now()
);
create index pitch_revisions_record on private.pitch_revisions (id, version);

create table private.pitch_images (
  id text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  type text not null check (type in ('image/png', 'image/jpeg')),
  w integer not null check (w > 0),
  h integer not null check (h > 0),
  data text not null check (length(data) between 1 and 2000000),
  added_at timestamptz not null default now()
);

alter table private.pitch_packs enable row level security;
alter table private.pitch_revisions enable row level security;
alter table private.pitch_images enable row level security;
revoke all on private.pitch_packs, private.pitch_revisions, private.pitch_images from public, anon, authenticated;

comment on table private.pitch_packs is 'Investor material, one JSON document per app. Private. Read and written by the site only through public.pitch_* with the write key.';
comment on table private.pitch_revisions is 'Every version of every pitch pack: who, when, full content.';
comment on table private.pitch_images is 'Pictures used in the decks, base64. Private.';

create function private.pitch_keep_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.pitch_revisions (id, version, data, actor) values (new.id, new.version, new.data, new.updated_by);
  return new;
end;
$$;
revoke all on function private.pitch_keep_revision() from public, anon, authenticated;
create trigger pitch_packs_revision after insert or update on private.pitch_packs
  for each row execute function private.pitch_keep_revision();

create function public.pitch_read(write_key text)
returns table (id text, data jsonb, version integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select p.id, p.data, p.version, p.updated_at from private.pitch_packs p order by p.id;
end;
$$;

-- Merges p_patch into the document's top-level fields. p_version 0 creates it.
-- Returns the new version, or null when the document isn't at p_version any more.
create function public.pitch_save(write_key text, p_id text, p_patch jsonb, p_version integer, p_actor text)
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
    insert into private.pitch_packs (id, data, updated_by) values (p_id, p_patch, p_actor)
    on conflict (id) do nothing
    returning version into v;
  else
    update private.pitch_packs p
       set data = p.data || p_patch, version = p.version + 1, updated_at = now(), updated_by = p_actor
     where p.id = p_id and p.version = p_version
    returning p.version into v;
  end if;
  return v;
end;
$$;

create function public.pitch_images_get(write_key text, p_ids text[])
returns table (id text, type text, w integer, h integer, data text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select i.id, i.type, i.w, i.h, i.data from private.pitch_images i where i.id = any(p_ids);
end;
$$;

revoke all on function public.pitch_read(text) from public;
revoke all on function public.pitch_save(text, text, jsonb, integer, text) from public;
revoke all on function public.pitch_images_get(text, text[]) from public;
grant execute on function public.pitch_read(text) to anon, authenticated;
grant execute on function public.pitch_save(text, text, jsonb, integer, text) to anon, authenticated;
grant execute on function public.pitch_images_get(text, text[]) to anon, authenticated;
