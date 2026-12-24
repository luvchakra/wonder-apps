#!/usr/bin/env bash
# The nightly database backup: copy, encrypt, store, then fetch the stored file back, restore it
# into a throwaway database and compare every row. Guide: docs/backups.md.
#
# The repository and its run logs are public: print names of steps and totals only, never data,
# and write nothing outside the temporary folder. The run fails, loudly, at the first problem.
set -euo pipefail
umask 077

for v in PGHOST PGUSER PGPASSWORD BACKUP_PASSPHRASE AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY R2_ENDPOINT R2_BUCKET; do
  [ -n "${!v:-}" ] || { echo "::error::$v is not set. See docs/backups.md."; exit 1; }
done
[ "${#BACKUP_PASSPHRASE}" -ge 24 ] || { echo "::error::BACKUP_PASSPHRASE is too short: use at least 24 characters."; exit 1; }

here=$(cd "$(dirname "$0")" && pwd)
bin=${PG_BIN:-/usr/lib/postgresql/17/bin}
export PATH="$bin:$PATH" AWS_DEFAULT_REGION=auto
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
prefix=wonderapps
keep_days=30
keep_least=14
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
s3() { aws --endpoint-url "$R2_ENDPOINT" "$@"; }

echo "1/5 Copy the database"
schemas=$(psql -X -At -v ON_ERROR_STOP=1 -f "$here/schemas.sql" | paste -sd, -)
[ -n "$schemas" ] || { echo "::error::No schemas found."; exit 1; }
SCHEMA_ARGS=""
for s in ${schemas//,/ }; do SCHEMA_ARGS+=" --schema=$s"; done
export SCHEMA_ARGS DUMP_FILE="$work/live.dump" LIVE_FINGERPRINT="$work/live.txt"
psql -X -q -At -v schemas="$schemas" -f "$here/dump.sql"
[ -f "$DUMP_FILE.ok" ] || { echo "::error::pg_dump failed."; exit 1; }
tables=$(grep -c '^table ' "$LIVE_FINGERPRINT" || true)
[ "$tables" -gt 0 ] || { echo "::error::The copy holds no tables."; exit 1; }

echo "2/5 Encrypt"
name="$prefix-$(date -u +%Y-%m-%dT%H%M%SZ).dump.gpg"
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 \
  --s2k-digest-algo SHA512 --s2k-count 65011712 --output "$work/$name" "$DUMP_FILE" 3<<<"$BACKUP_PASSPHRASE"
rm -f "$DUMP_FILE"

echo "3/5 Store"
s3 s3 cp --only-show-errors "$work/$name" "s3://$R2_BUCKET/$prefix/$name"

echo "4/5 Fetch it back, restore it into a throwaway database and compare"
s3 s3 cp --only-show-errors "s3://$R2_BUCKET/$prefix/$name" "$work/fetched.gpg"
"$here/check-restore.sh" "$work/fetched.gpg" "$work/restored.txt"
if ! diff -q "$LIVE_FINGERPRINT" "$work/restored.txt" >/dev/null; then
  echo "::error::The restored copy differs from the live database in:"
  diff "$LIVE_FINGERPRINT" "$work/restored.txt" | grep '^[<>]' | cut -d'|' -f1 | sort -u
  exit 1
fi

echo "5/5 Remove copies older than $keep_days days (always keeping the newest $keep_least)"
cutoff=$(date -u -d "$keep_days days ago" +%Y-%m-%dT%H%M%SZ)
s3 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$prefix/$prefix-" --query 'Contents[].Key' --output text |
  tr '\t' '\n' | sort -r > "$work/keys.txt"
tail -n "+$((keep_least + 1))" "$work/keys.txt" | while read -r key; do
  taken=${key##*/"$prefix-"}
  if [[ "${taken%.dump.gpg}" < "$cutoff" ]]; then s3 s3 rm --only-show-errors "s3://$R2_BUCKET/$key"; fi
done

echo "Backed up and restored: $tables tables, every row identical. Copies kept: $(s3 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$prefix/$prefix-" --query 'length(Contents)' --output text)."
