#!/usr/bin/env bash
# Restores one encrypted copy into a throwaway Postgres on this machine and prints its fingerprint.
# It starts its own empty server on a private socket, so it can't touch the live database.
#
#   BACKUP_PASSPHRASE=… scripts/backup/check-restore.sh <file.dump.gpg> [fingerprint-output]
#
# Set KEEP=1 to leave the restored database running and print how to open it.
set -euo pipefail
: "${BACKUP_PASSPHRASE:?}"
file=$1
out=${2:-/dev/stdout}
here=$(cd "$(dirname "$0")" && pwd)
bin=${PG_BIN:-/usr/lib/postgresql/17/bin}
# The connection settings of the live database must not leak into this script.
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE PGSSLMODE PGOPTIONS

work=$(mktemp -d)
cleanup() {
  if [ "${KEEP:-}" = 1 ]; then
    echo "Restored database: $bin/psql -h $work -U postgres restored   (stop: $bin/pg_ctl -D $work/data stop; then delete $work)" >&2
    return
  fi
  "$bin/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt --output "$work/restore.dump" "$file" 3<<<"$BACKUP_PASSPHRASE"

"$bin/initdb" -D "$work/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"$bin/pg_ctl" -D "$work/data" -w -l "$work/server.log" -o "-c listen_addresses='' -k $work" start >/dev/null
export PGHOST=$work PGUSER=postgres
"$bin/createdb" restored
"$bin/psql" -X -q -v ON_ERROR_STOP=1 -d restored -f "$here/prelude.sql"
"$bin/pg_restore" --exit-on-error --dbname=restored "$work/restore.dump"
rm -f "$work/restore.dump"

schemas=$("$bin/psql" -X -At -d restored -f "$here/schemas.sql" | paste -sd, -)
"$bin/psql" -X -q -At -v ON_ERROR_STOP=1 -v schemas="$schemas" -d restored -f "$here/fingerprint.sql" > "$out"
