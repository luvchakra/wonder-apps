-- Connections: a corrected sheet updates the entries of the one before it (2026-12-25).
--
-- `source` was "<sheet id>:<key>", so a new upload would have added everything a second time. The
-- key alone now says which imported connection it is, whichever sheet it came from.
update private.connections set source = split_part(source, ':', 2) where source like '%:%';
comment on column private.connections.source is 'For an imported connection: its key in the sheet''s plan. Stays the same across uploads.';
