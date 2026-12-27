-- Show an app's channel on the public site as soon as it exists (2026-12-27).
--
-- Until now a channel showed only while marketing on it was switched on. Pausing holds posts; it doesn't close the
-- channel, so a paused one now shows too. "Off", or no address, keeps it hidden. WonderID stays out while its
-- marketing is on hold. Replaces the function's body only; changes and removes no data.

create or replace function public.social_accounts() returns table (app text, platform text, handle text, url text)
language sql stable security definer set search_path = '' as $$
  select split_part(id, '-', 3), split_part(id, '-', 2), ltrim(data ->> 'handle', '@'), data ->> 'url'
  from private.marketing_records
  where id like 'account-%'
    and split_part(id, '-', 3) <> 'wonderid'
    and data ->> 'mode' in ('on', 'paused')
    and data ->> 'handle' <> ''
    and data ->> 'url' ~ '^https://www\.(youtube|instagram)\.com/[^?#]+$'
  order by 1, 2 desc;
$$;

comment on function public.social_accounts() is 'Public: handle and address of each app channel in the Marketing menu that is not off.';
