-- Encrypted values for Connections (/dashboard/connections, 2026-12-24).
--
-- One row per secret. First in are the uploaded credential sheets (kind 'sheet'); single
-- passwords and keys (kind 'value') come with the Connections pages. The app encrypts each one
-- (AES-256-GCM) before it reaches the database; the key lives only in the hosting settings
-- (CONNECTIONS_KEY_SECRET). A sheet's `outline` says what it looks like, with every hidden value
-- already replaced. The table is private; the functions below require the write key (the
-- 'progress' row of private.write_keys), and the listing never returns an encrypted value.
-- No DELETE anywhere: removing wipes the value and the outline and keeps who and when.

create table private.connection_secrets (
  id uuid primary key,
  kind text not null check (kind in ('sheet', 'value')),
  label text not null check (length(label) between 1 and 200),
  sealed text check (length(sealed) <= 4000000),
  outline jsonb,
  added_at timestamptz not null default now(),
  added_by text not null,
  removed_at timestamptz,
  removed_by text,
  check (case when removed_at is null then sealed is not null and (kind <> 'sheet' or outline is not null) else sealed is null and outline is null end)
);
alter table private.connection_secrets enable row level security;
revoke all on private.connection_secrets from public, anon, authenticated;

comment on table private.connection_secrets is 'Credentials encrypted by the app: uploaded sheets and single values. Read and written only through public.connection_* functions with the write key.';

create function public.connection_sheets_list(write_key text)
returns table (id uuid, name text, outline jsonb, uploaded_at timestamptz, uploaded_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select s.id, s.label, s.outline, s.added_at, s.added_by
    from private.connection_secrets s where s.kind = 'sheet' and s.removed_at is null order by s.added_at desc;
end;
$$;

create function public.connection_sheet_add(write_key text, p_id uuid, p_name text, p_sealed text, p_outline jsonb, p_actor text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_actor is null or length(p_actor) not between 1 and 200 then
    raise exception 'actor required' using errcode = '22023';
  end if;
  if p_sealed is null or p_sealed not like 'v1.%' then
    raise exception 'bad sheet' using errcode = '22023';
  end if;
  insert into private.connection_secrets (id, kind, label, sealed, outline, added_by) values (p_id, 'sheet', p_name, p_sealed, p_outline, p_actor);
end;
$$;

create function public.connection_sheet_remove(write_key text, p_id uuid, p_actor text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_actor is null or length(p_actor) not between 1 and 200 then
    raise exception 'actor required' using errcode = '22023';
  end if;
  update private.connection_secrets s set sealed = null, outline = null, removed_at = now(), removed_by = p_actor
   where s.id = p_id and s.kind = 'sheet' and s.removed_at is null;
end;
$$;

revoke all on function public.connection_sheets_list(text) from public;
revoke all on function public.connection_sheet_add(text, uuid, text, text, jsonb, text) from public;
revoke all on function public.connection_sheet_remove(text, uuid, text) from public;
grant execute on function public.connection_sheets_list(text) to anon, authenticated;
grant execute on function public.connection_sheet_add(text, uuid, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.connection_sheet_remove(text, uuid, text) to anon, authenticated;
