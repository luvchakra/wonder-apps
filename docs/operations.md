# Operations runbook

Reference values and one-off steps. The rules that apply to every change are in `CLAUDE.md`.

## Vercel

- Account `kunals-projects-9f64757f` (Hobby, team `team_nGnxn1FrUI78kVpMm12R7FIF`; moved from
  `luvchakras-projects` on 2026-10-15). Project `prj_eAN93HE8LG4URCWU0JlhBQtokWuM`.
- The deployment cap is shared with WonderHome, which is in the same account.
- Crons (`vercel.json`, UTC): progress every four hours from `01:10`; dashboard every four
  hours from `02:40` (one daily entry per run, told apart by `?run=`, because Hobby allows each once a day); newsletter
  weekly `Mon 03:30`; newsletter monthly `1st 03:45`.
- Schedules (`vercel.json`, India time): ticket email `08:00` and `18:00` daily; notices (new accounts, tool use) every 20 minutes.
  The free plan allows one run every 15 minutes at most and 5,000 runs a month for the whole account; these use about 4,400.

## Email

- `src/lib/mailer.ts` defaults: `SMTP_HOST` `smtpout.secureserver.net`, `SMTP_PORT` `465`,
  `SMTP_USER` `connect@wonderapps.biz`.
- Variables are listed in `.env.example`.

## Rotate the progress write key

1. Set the new `PROGRESS_WRITE_KEY` in Vercel.
2. In the Supabase SQL editor, store its hash:
   `update private.write_keys set sha256 = extensions.digest('<key>', 'sha256') where name = 'progress';`

## Tracker source token (optional)

`GITHUB_SOURCE_TOKEN` lets the site read the product progress files through GitHub's API. Unset, or
refused by GitHub, the files are read without signing in.

1. On GitHub, create a fine-grained personal access token: only the five product repositories,
   repository permission Contents: Read-only, nothing else.
2. Set it as `GITHUB_SOURCE_TOKEN` in Vercel (Production) and redeploy.
3. Replace it before it expires. A refused token shows in the logs as `[github-source]`.
