-- Takes the copy and its fingerprint from one snapshot, so a write during the backup can't make
-- them disagree. Run by nightly.sh, which sets SCHEMA_ARGS, DUMP_FILE and LIVE_FINGERPRINT.
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;

-- Accounts and uploaded files live in schemas this backup leaves out. There are none today; the
-- first one must stop the backup rather than be left out quietly.
do $$
begin
  if exists (select 1 from auth.users) or exists (select 1 from storage.objects) then
    raise exception 'The database now holds user accounts or uploaded files, which this backup does not cover. Extend scripts/backup first.';
  end if;
end $$;

select pg_export_snapshot() as snapshot \gset
\setenv SNAPSHOT :snapshot
\getenv fingerprint_file LIVE_FINGERPRINT
\o :fingerprint_file
\ir fingerprint.sql
\o
\! pg_dump --format=custom --compress=9 --snapshot="$SNAPSHOT" $SCHEMA_ARGS --file="$DUMP_FILE" && touch "$DUMP_FILE.ok"
commit;
