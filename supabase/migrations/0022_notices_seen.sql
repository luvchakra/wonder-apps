-- What the founder has already been emailed about (founder's request, 2026-12-27).
--
-- One row per thing watched: each app's new accounts, and the use of this site's free tools. `counts` is
-- the last week of daily totals as they were at the last check, so the next check can tell what is new.
-- Totals only: no account, name, address or time of day reaches this table. Adds only; changes nothing.

create table private.notices_seen (
  id text primary key check (id ~ '^[a-z-]{2,40}$'),
  counts jsonb not null check (jsonb_typeof(counts) = 'object' and octet_length(counts::text) <= 1000000),
  at timestamptz not null default now()
);
alter table private.notices_seen enable row level security;
revoke all on private.notices_seen from public, anon, authenticated;
comment on table private.notices_seen is 'Daily totals already reported by email. Never a person. Read and written only with the write key.';

create function public.notices_seen_read(write_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from private.notices_seen s), '[]'::jsonb);
end;
$$;

create function public.notices_seen_store(write_key text, p_id text, p_counts jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.notices_seen as s (id, counts, at) values (p_id, p_counts, clock_timestamp())
  on conflict (id) do update set counts = excluded.counts, at = excluded.at;
end;
$$;

revoke all on function public.notices_seen_read(text) from public;
revoke all on function public.notices_seen_store(text, text, jsonb) from public;
grant execute on function public.notices_seen_read(text) to anon, authenticated;
grant execute on function public.notices_seen_store(text, text, jsonb) to anon, authenticated;
