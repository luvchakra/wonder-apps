-- Fresher dashboard data that survives a bad collection (founder's request, 2026-12-24).
--
-- 1. A collection that can't reach a product no longer replaces numbers that were read. The last
--    good row stays, with when and why the newest attempt failed beside it, so the page can say so.
-- 2. The build tracker is read several times a day: a later live reading replaces today's row
--    (it used to be "the first of a day wins"). A backfill still never changes an existing day.
-- 3. The progress files the Development pages show are kept here too, not only read from their source.

-- ---------------------------------------------------------------- 1. dashboard numbers

alter table private.dashboard_snapshots
  add column failed_at timestamptz,
  add column failed_note text;

comment on column private.dashboard_snapshots.failed_at is
  'Set when a later collection the same day could not reach the product: the row keeps the last good numbers.';

create or replace function public.record_dashboard_snapshot(write_key text, payload jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
  kept integer;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(payload -> 'rows') <> 'array' or jsonb_array_length(payload -> 'rows') = 0 then
    raise exception 'a snapshot needs at least one row' using errcode = '22023';
  end if;
  if jsonb_array_length(payload -> 'rows') > 100 then
    raise exception 'too many rows' using errcode = '22023';
  end if;

  insert into private.dashboard_snapshots as d
    (product_slug, period, captured_on, window_start, window_end, window_prev_start, window_tz,
     window_days, status, note, results, fetched_at, stored_at)
  select x ->> 'product_slug', x ->> 'period', (x ->> 'captured_on')::date,
         (x -> 'window' ->> 'start')::timestamptz, (x -> 'window' ->> 'end')::timestamptz,
         (x -> 'window' ->> 'prev_start')::timestamptz, left(x -> 'window' ->> 'tz', 64),
         (x -> 'window' ->> 'days')::int, x ->> 'status', left(x ->> 'note', 500),
         coalesce(x -> 'results', '{}'::jsonb), (x ->> 'fetched_at')::timestamptz, now()
    from jsonb_array_elements(payload -> 'rows') x
  on conflict (product_slug, period, captured_on) do update set
    window_start = excluded.window_start, window_end = excluded.window_end,
    window_prev_start = excluded.window_prev_start, window_tz = excluded.window_tz,
    window_days = excluded.window_days, status = excluded.status, note = excluded.note,
    results = excluded.results, fetched_at = excluded.fetched_at, stored_at = now(),
    failed_at = null, failed_note = null
    where excluded.status <> 'unreachable' or d.status not in ('ok', 'partial');
  get diagnostics n = row_count;

  update private.dashboard_snapshots d
     set failed_at = (x ->> 'fetched_at')::timestamptz, failed_note = left(x ->> 'note', 500)
    from jsonb_array_elements(payload -> 'rows') x
   where x ->> 'status' = 'unreachable' and d.status in ('ok', 'partial')
     and d.product_slug = x ->> 'product_slug' and d.period = x ->> 'period'
     and d.captured_on = (x ->> 'captured_on')::date;
  get diagnostics kept = row_count;
  return n + kept;
end;
$$;

-- The most recent numbers for every (product, period). When the newest attempt couldn't reach the
-- product, that is the last row that was read, with the failure in failed_at and failed_note.
drop function public.dashboard_snapshots_latest(text);
create function public.dashboard_snapshots_latest(write_key text)
returns table (
  product_slug text, period text, captured_on date, window_start timestamptz, window_end timestamptz,
  window_prev_start timestamptz, window_tz text, window_days integer, status text, note text,
  results jsonb, fetched_at timestamptz, failed_at timestamptz, failed_note text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    with newest as (
      select distinct on (s.product_slug, s.period) s.*
        from private.dashboard_snapshots s
       order by s.product_slug, s.period, s.captured_on desc
    ), good as (
      select distinct on (s.product_slug, s.period) s.*
        from private.dashboard_snapshots s
       where s.status in ('ok', 'partial')
       order by s.product_slug, s.period, s.captured_on desc
    )
    select r.product_slug, r.period, r.captured_on, r.window_start, r.window_end, r.window_prev_start,
           r.window_tz, r.window_days, r.status, r.note, r.results, r.fetched_at, r.failed_at, r.failed_note
      from newest r
     where r.status <> 'unreachable'
        or not exists (select 1 from good g where g.product_slug = r.product_slug and g.period = r.period)
    union all
    select g.product_slug, g.period, g.captured_on, g.window_start, g.window_end, g.window_prev_start,
           g.window_tz, g.window_days, g.status, g.note, g.results, g.fetched_at, r.fetched_at, r.note
      from good g
      join newest r on r.product_slug = g.product_slug and r.period = g.period
     where r.status = 'unreachable';
end;
$$;

revoke all on function public.dashboard_snapshots_latest(text) from public;
grant execute on function public.dashboard_snapshots_latest(text) to anon, authenticated;

-- ---------------------------------------------------------------- 2. build tracker

create or replace function public.record_progress_snapshot(write_key text, payload jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  expected bytea;
  snap_id bigint;
  r jsonb;
  i integer := 0;
begin
  select sha256 into expected from private.write_keys where name = 'progress';
  if expected is null or write_key is null
     or extensions.digest(write_key, 'sha256') <> expected then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(payload -> 'rows') <> 'array' or jsonb_array_length(payload -> 'rows') = 0 then
    raise exception 'a snapshot needs at least one row' using errcode = '22023';
  end if;

  insert into public.progress_snapshots
    (product_slug, captured_on, source, source_commit, source_last_updated, current_focus,
     total, done, partial, not_started, set_aside)
  select payload ->> 'product_slug', (payload ->> 'captured_on')::date, payload ->> 'source',
         payload ->> 'source_commit', left(payload ->> 'source_last_updated', 40), left(payload ->> 'current_focus', 4000),
         coalesce(sum((x ->> 'total')::int), 0), coalesce(sum((x ->> 'done')::int), 0),
         coalesce(sum((x ->> 'partial')::int), 0), coalesce(sum((x ->> 'notStarted')::int), 0),
         coalesce(sum((x ->> 'setAside')::int), 0)
    from jsonb_array_elements(payload -> 'rows') x
  on conflict (product_slug, captured_on) do update set
    captured_at = now(), source = excluded.source, source_commit = excluded.source_commit,
    source_last_updated = excluded.source_last_updated, current_focus = excluded.current_focus,
    total = excluded.total, done = excluded.done, partial = excluded.partial,
    not_started = excluded.not_started, set_aside = excluded.set_aside
    where excluded.source = 'live'
  returning id into snap_id;

  if snap_id is null then
    return null;
  end if;

  delete from public.progress_snapshot_rows where snapshot_id = snap_id;
  for r in select * from jsonb_array_elements(payload -> 'rows') loop
    insert into public.progress_snapshot_rows
      (snapshot_id, position, row_id, name, total, done, partial, not_started, set_aside, status, note)
    values (snap_id, i, r ->> 'id', left(r ->> 'name', 200), (r ->> 'total')::int, (r ->> 'done')::int,
            (r ->> 'partial')::int, (r ->> 'notStarted')::int, (r ->> 'setAside')::int,
            left(r ->> 'status', 60), left(r ->> 'note', 1000));
    i := i + 1;
  end loop;
  return snap_id;
end;
$$;

-- ---------------------------------------------------------------- 3. progress files

create table private.progress_documents (
  source text primary key check (length(source) between 3 and 300), -- repository/path
  product_slug text not null check (product_slug ~ '^[a-z0-9-]+$'),
  body text not null check (length(body) between 1 and 3000000),
  fetched_at timestamptz not null default now()
);
comment on table private.progress_documents is
  'The latest copy of each progress file shown on /dashboard/development. Read and written only with the write key.';

create function public.record_progress_document(write_key text, p_source text, p_product text, p_body text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz;
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.progress_documents (source, product_slug, body)
  values (p_source, p_product, p_body)
  on conflict (source) do update set product_slug = excluded.product_slug, body = excluded.body, fetched_at = now()
  returning fetched_at into at;
  return at;
end;
$$;

-- p_head limits each file to its first characters (the overview needs only the top table).
create function public.progress_documents(write_key text, p_product text, p_head integer default null)
returns table (source text, body text, fetched_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select d.source, case when p_head is null then d.body else left(d.body, p_head) end, d.fetched_at
      from private.progress_documents d
     where d.product_slug = p_product;
end;
$$;

revoke all on function public.record_progress_document(text, text, text, text) from public;
revoke all on function public.progress_documents(text, text, integer) from public;
grant execute on function public.record_progress_document(text, text, text, text) to anon, authenticated;
grant execute on function public.progress_documents(text, text, integer) to anon, authenticated;
