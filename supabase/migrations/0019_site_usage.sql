-- How this site is used, as daily totals (founder's request, 2026-12-27).
--
-- One counter per day and thing counted: a page seen, a visit from a kind of website, a free tool used,
-- a click to one of our apps. There is no row per visitor or per visit, so nothing here can describe a
-- person: no IP address, identifier, time of day or file detail reaches this table. The site's server
-- decides the names (src/lib/usage/events.ts) and only it can write, with the write key.

create table private.site_usage (
  day date not null,
  kind text not null check (kind in ('view', 'visit', 'file', 'done', 'click')),
  name text not null check (length(name) between 1 and 80),
  detail text not null default '' check (length(detail) <= 80),
  n bigint not null default 0 check (n >= 0),
  primary key (day, kind, name, detail)
);
alter table private.site_usage enable row level security;

comment on table private.site_usage is
  'Daily totals of how the public site is used. Counters only, never a visitor. Read and written only through public.record_site_usage / public.site_usage with the write key.';

create function public.record_site_usage(write_key text, p_day date, p_kind text, p_name text, p_detail text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_day is null or abs(p_day - current_date) > 1 then
    raise exception 'only today can be counted' using errcode = '22023';
  end if;
  insert into private.site_usage as u (day, kind, name, detail, n)
  values (p_day, p_kind, p_name, coalesce(p_detail, ''), 1)
  on conflict (day, kind, name, detail) do update set n = u.n + 1;
end;
$$;

-- { since: the first day ever counted (null before that), rows: [{ day, kind, name, detail, n }] }.
-- One JSON value, because the REST layer cuts long lists of rows off.
create function public.site_usage(write_key text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'since', (select min(u.day) from private.site_usage u),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('day', u.day, 'kind', u.kind, 'name', u.name, 'detail', u.detail, 'n', u.n))
        from private.site_usage u
       where u.day between p_from and p_to), '[]'::jsonb));
end;
$$;

revoke all on function public.record_site_usage(text, date, text, text, text) from public;
revoke all on function public.site_usage(text, date, date) from public;
grant execute on function public.record_site_usage(text, date, text, text, text) to anon, authenticated;
grant execute on function public.site_usage(text, date, date) to anon, authenticated;
