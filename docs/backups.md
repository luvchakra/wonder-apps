# Database backups

Every night at 20:15 UTC (01:45 IST) `.github/workflows/backup-nightly.yml` runs
`scripts/backup/nightly.sh`:

1. copies every schema of ours (`schemas.sql`) with `pg_dump`, signed in as `backup_reader`,
   which can read everything and change nothing;
2. encrypts the copy with AES-256 (`gpg`), so the storage provider only ever holds ciphertext;
3. stores it in the private Cloudflare R2 bucket `wonder-backups`, folder `wonderapps/`;
4. fetches the stored file back, restores it into a throwaway Postgres on the runner and compares
   it with the live database: a hash of every row of every table, sequences, functions, policies,
   indexes, constraints and triggers. Any difference fails the run;
5. removes copies older than 30 days, always keeping the newest 14.

Up to a day of changes can be lost. The repository and its logs are public: the scripts print
table names and totals only, and nothing is ever kept as an artifact.

## Alerts

- A failed run: GitHub emails the owner.
- No good run in 26 hours, for any reason, including a night that never started: the daily
  collection emails everyone in `DASHBOARD_ALLOWED_EMAILS` (`src/lib/dashboard/backup.ts`). If the
  repository becomes private, that check needs `GITHUB_SOURCE_TOKEN` to include this repository
  with Actions: Read-only; until then it emails that it could not check.

## What is not covered

- Supabase's own schemas (`auth`, `storage`, `vault`). They are empty today; the first user account
  or uploaded file makes the backup fail with a message, so it gets extended rather than missed.
- Project settings: API keys, the `ensure_rls` event trigger, Vercel variables.

## Set-up

| Secret (GitHub → Settings → Secrets and variables → Actions) | What it is |
|---|---|
| `BACKUP_DB_PASSWORD` | The password given to `backup_reader` in `scripts/backup/role.sql` |
| `BACKUP_PASSPHRASE` | Encrypts the copies. At least 24 characters. **Also keep it in a password manager: without it no copy can be opened, and GitHub never shows it again** |
| `R2_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token, Object Read & Write, limited to `wonder-backups` |

A bucket lock rule of 14 days on `wonder-backups` stops anyone, including someone holding that
token, from deleting or replacing a recent copy.

## Restore

Look inside a copy, without touching the live database (needs Postgres 17 and `gpg`; not as root):

    KEEP=1 BACKUP_PASSPHRASE='…' scripts/backup/check-restore.sh wonderapps-<date>.dump.gpg

After losing the database, restore into a **new** Supabase project, never over the live one:

1. Download the newest file from R2 and decrypt it: `gpg --decrypt --output live.dump <file>`.
2. `pg_restore --no-owner --dbname "<new project's session pooler URL>" live.dump`. Expected
   messages, because a new project already has them: schema `public` and function `rls_auto_enable`
   exist, and default privileges of `supabase_admin` can't be changed. Look into any other error.
   (Only the throwaway restore is rehearsed nightly; this step hasn't been tried on a real project.)
3. Check the counts, then point `WONDERAPPS_SUPABASE_URL` and `WONDERAPPS_SUPABASE_PUBLISHABLE_KEY`
   at the new project in Vercel and redeploy.
4. Run `role.sql` in the new project and update `PGHOST` and `PGUSER` in the workflow.
