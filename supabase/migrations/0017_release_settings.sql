-- What runs around an app's releases (founder's request, 2026-12-26): whether its automatic tests run at
-- all, whether they may stop a release, and whether the live site is checked after going live.
--
-- Every change is a new row holding all three and none is ever edited, so the newest row per app is the
-- setting and the rest is its history. An app without a row has the defaults in src/lib/releases/model.ts.
-- Read and written only by the server with the write key.
create table private.release_settings (
  id bigint generated always as identity primary key,
  app text not null check (app ~ '^[a-z]{1,30}$'),
  tests boolean not null,
  holds boolean not null,
  live boolean not null,
  changed_at timestamptz not null default now(),
  changed_by text not null check (length(changed_by) between 1 and 200)
);
create index release_settings_app on private.release_settings (app, id desc);
alter table private.release_settings enable row level security;
revoke all on private.release_settings from public, anon, authenticated;

-- The latest ten changes of each app, newest first.
create function public.release_settings(write_key text)
returns table (app text, tests boolean, holds boolean, live boolean, changed_at timestamptz, changed_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select s.app, s.tests, s.holds, s.live, s.changed_at, s.changed_by
      from (select x.*, row_number() over (partition by x.app order by x.id desc) as n from private.release_settings x) s
     where s.n <= 10
     order by s.id desc;
end;
$$;

create function public.release_setting_set(write_key text, p_app text, p_tests boolean, p_holds boolean, p_live boolean, p_actor text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.dashboard_key_ok(write_key) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into private.release_settings (app, tests, holds, live, changed_by) values (p_app, p_tests, p_holds, p_live, p_actor);
end;
$$;

revoke all on function public.release_settings(text) from public;
revoke all on function public.release_setting_set(text, text, boolean, boolean, boolean, text) from public;
grant execute on function public.release_settings(text) to anon, authenticated;
grant execute on function public.release_setting_set(text, text, boolean, boolean, boolean, text) to anon, authenticated;
