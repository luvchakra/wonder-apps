-- The backup's own login: it can read every table and change nothing. Run once in the Supabase
-- SQL editor. Put a password of 32 or more letters and digits between the quotes on the first
-- line; the same password goes in the BACKUP_DB_PASSWORD secret (docs/backups.md).
--
-- To change the password later, run it again. To remove it: drop owned by backup_reader; drop role backup_reader;
set backup.password = 'PASTE-PASSWORD-HERE';

do $$
declare p text := current_setting('backup.password');
begin
  if p !~ '^[A-Za-z0-9]{32,}$' then
    raise exception 'Nothing was changed: use a password of at least 32 letters and digits.';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'backup_reader') then
    create role backup_reader;
  end if;
  execute format('alter role backup_reader login bypassrls connection limit 5 password %L', p);
end $$;

-- bypassrls above: without it a copy would silently or loudly miss rows behind row-level security.
grant pg_read_all_data to backup_reader;
alter role backup_reader set default_transaction_read_only = on;
