-- The apps' own social channels, for the public site (2026-12-27).
--
-- The Marketing menu's channel records are private. This gives out four things only (app, platform, handle and
-- address), and only for a channel that has an address and is switched on. WonderID stays out while its
-- marketing is on hold. Adds a function; changes and removes nothing.

create function public.social_accounts() returns table (app text, platform text, handle text, url text)
language sql stable security definer set search_path = '' as $$
  select split_part(id, '-', 3), split_part(id, '-', 2), ltrim(data ->> 'handle', '@'), data ->> 'url'
  from private.marketing_records
  where id like 'account-%'
    and split_part(id, '-', 3) <> 'wonderid'
    and data ->> 'mode' = 'on'
    and data ->> 'handle' <> ''
    and data ->> 'url' ~ '^https://www\.(youtube|instagram)\.com/[^?#]+$'
  order by 1, 2 desc;
$$;

revoke all on function public.social_accounts() from public;
grant execute on function public.social_accounts() to anon, authenticated;
comment on function public.social_accounts() is 'Public: handle and address of each app channel that is switched on in the Marketing menu.';
