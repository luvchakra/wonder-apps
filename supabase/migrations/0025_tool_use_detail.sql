-- More useful totals of how the free tools are used (founder's request, 2026-12-27).
--
-- Two more things are counted: `failed` (a tool showed an error) and `next` (a tool used after another one in
-- the same visit). `file`, `done` and `failed` also carry the kind of device and of website, as `Phone|Google`.
-- Still one counter per day, never a row per visitor or visit. Allows more kinds; removes no data.

alter table private.site_usage
  drop constraint site_usage_kind_check,
  add constraint site_usage_kind_check check (kind in ('view', 'visit', 'file', 'done', 'failed', 'next', 'click'));
