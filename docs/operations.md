# Operations runbook

Reference values and one-off steps. The rules that apply to every change are in `CLAUDE.md`.

## Vercel

- Account `team_nGnxn1FrUI78kVpMm12R7FIF` (Hobby; moved from an older team on 2026-10-15; its name stays out of this
  public repository, and the CLI takes the id as `--scope`). Project `prj_eAN93HE8LG4URCWU0JlhBQtokWuM`.
- The deployment cap is shared with WonderHome, which is in the same account.
- Crons (`vercel.json`, UTC): progress every four hours from `01:10`; dashboard every four
  hours from `02:40` (one daily entry per run, told apart by `?run=`, because Hobby allows each once a day); newsletter
  weekly `Mon 03:30`; newsletter monthly `1st 03:45`.
- Schedules (`vercel.json`, India time): ticket email `08:00` and `18:00` daily; notices (new accounts, tool use) every 20 minutes;
  uploads to YouTube every two hours at `:12`.
  The free plan allows one run every 15 minutes at most and 5,000 runs a month for the whole account; these use about 4,750, so there is no room for an hourly one.

## Usage

The free plan gives each hosting account 4 hours of server time ("Active CPU"), 1 million requests and 1 million
function calls in a **moving window of 30 days**. Over it, every site in the account is paused until someone acts.

- Look: `node scripts/hosting-usage.mjs --scope <team>` (needs access to that account). It lists each allowance, the
  pace, and in how many days it would run out; it exits with 1 from 50%, or when the pace would use it up in a month.
  It tries again for up to 5 minutes when it is refused, then prints FAILED and exits with 2: no lines is never "all ok".
- Which pages or callers: `npx vercel metrics vercel.cdn_request.count --group-by requestPath --since 12h` (also
  `clientUserAgent`, `asnName`); server time per route, last 30 minutes only on the free plan:
  `npx vercel metrics vercel.function_invocation.function_cpu_time_ms --aggregation sum --group-by route --since 29m`.
- What costs here, measured 2026-12-27: our own releases (71 in a day; each empties the page cache and was followed by
  a check that opened 11 pages twice, 346 requests; 124 since HUB-65), pages rebuilt every five minutes, and links that fetched dozens of pages ahead.
- Storage: every release that is kept stores its functions, and the free plan allows 10 GB per account. The usage check
  can't read it; see Functions Storage on the account's Usage page. `scripts/function-size.mjs` (part of `npm run check` and CI)
  fails when a function is over 25 MB. Until 2026-12-28 the picture library "sharp" made each 53 MB; `outputFileTracingExcludes`
  keeps it out, and what hosting stores
  for a release went from 44 to 10 MB.
- Keep it low: pages are built once and rebuilt at most hourly (`CONTENT_REVALIDATE`); public links are `QuietLink`;
  a page that needs only something from its address reads that in the browser (`/contact`); `/api/version` is static;
  open dashboard tabs stop refreshing after 15 minutes; batch small
  changes into one release.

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
