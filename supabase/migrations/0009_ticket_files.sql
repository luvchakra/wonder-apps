-- Screenshots on tickets (/dashboard/tickets, 2026-12-24).
--
-- Private, like the tickets: read and written only through the functions below with the write
-- key, and served by the site to signed-in admins. The ticket's comment holds the file's id and
-- name. Files are never changed once added. No DELETE anywhere.

create table private.ticket_files (
  id uuid primary key,
  ticket text not null check (ticket ~ '^[A-Za-z0-9_-]{1,80}$'),
  type text not null check (type in ('image/png', 'image/jpeg', 'image/webp')),
  data text not null check (length(data) between 1 and 2000000),
  added_at timestamptz not null default now(),
  added_by text not null check (length(added_by) between 1 and 200)
);
alter table private.ticket_files enable row level security;
revoke all on private.ticket_files from public, anon, authenticated;

comment on table private.ticket_files is 'Screenshots on tickets, base64. Private. Read and written only through public.ticket_file_* with the write key.';

create function public.ticket_file_add(write_key text, p_id uuid, p_ticket text, p_type text, p_data text, p_actor text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.ticket_files (id, ticket, type, data, added_by) values (p_id, p_ticket, p_type, p_data, p_actor);
end;
$$;

create function public.ticket_file_get(write_key text, p_id uuid)
returns table (type text, data text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select f.type, f.data from private.ticket_files f where f.id = p_id;
end;
$$;

revoke all on function public.ticket_file_add(text, uuid, text, text, text, text) from public;
revoke all on function public.ticket_file_get(text, uuid) from public;
grant execute on function public.ticket_file_add(text, uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.ticket_file_get(text, uuid) to anon, authenticated;
