-- Where each app's new members came from, as daily totals (founder's request, 2026-12-27).
--
-- One row per app: the list its read-only view gives, { day, source, medium, campaign, landing, members }.
-- Totals only: no account, name, address or time of day reaches this table. A failed reading notes why
-- and keeps the last good list. Everything is private and needs the write key.

create table private.member_sources (
  app text primary key check (app ~ '^[a-z]{2,20}$'),
  rows jsonb not null default '[]'::jsonb check (jsonb_typeof(rows) = 'array' and octet_length(rows::text) <= 5000000),
  at timestamptz not null default now(),
  ok_at timestamptz,
  problem text check (length(problem) <= 300)
);
alter table private.member_sources enable row level security;
revoke all on private.member_sources from public, anon, authenticated;
comment on table private.member_sources is 'New members per app, day and kind of source. Totals only, never a person.';

create function public.member_sources_read(write_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.app) from private.member_sources s), '[]'::jsonb);
end;
$$;

-- With p_problem set, only the problem is noted and the last good list stays.
create function public.member_sources_store(write_key text, p_app text, p_rows jsonb, p_problem text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.member_sources as s (app, rows, at, ok_at, problem)
  values (p_app, case when p_problem is null then p_rows else '[]'::jsonb end, now(), case when p_problem is null then now() end, p_problem)
  on conflict (app) do update
    set rows = case when p_problem is null then excluded.rows else s.rows end,
        at = now(), ok_at = coalesce(excluded.ok_at, s.ok_at), problem = excluded.problem;
end;
$$;

revoke all on function public.member_sources_read(text) from public;
revoke all on function public.member_sources_store(text, text, jsonb, text) from public;
grant execute on function public.member_sources_read(text) to anon, authenticated;
grant execute on function public.member_sources_store(text, text, jsonb, text) to anon, authenticated;
