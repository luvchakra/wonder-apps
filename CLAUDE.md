# WonderApps

Home of free browser tools that advertise WonderApps' AI-native startups, and their investor portfolio: WonderHome, WonderWorks (formerly WonderJobs), Wonder Creator,
WonderArk, WonderID (formerly WonderAgent). Next.js 16, React 19, TypeScript, Tailwind 4,
Framer Motion, zod, nodemailer (GoDaddy SMTP), Supabase over REST. Pages pre-render from
Supabase at most hourly (dashboard Refresh: at once). System font stack on purpose.

## Every session

- Next.js 16 here is not the version you know: read the note at the end of this file before writing code.
- Setup: `.claude/hooks/session-start.sh` installs npm dependencies on the web.
- Pre-push gate: `npm run check` (lint, typecheck, unit tests, build). Add `npm run decks` when a deck changed.
- Replies: the outcome and what to check, not the steps.
- Token rules: see Token economy.

## Commands

Scripts: `package.json`. Gate `npm run check`; E2E `npm run e2e -- [specs]`; decks `npm run decks`; progress `npm run progress` (`-- --local <dir>`) and `npm run progress:backfill`.

## Layout

Full map: `docs/architecture.md`. Copy lives in Supabase `content_documents`, read by `src/lib/content/` (`schema.ts` validates). Snapshots: `src/lib/progress/`. Shared code: `src/content/`. Tracker: `src/lib/tracker-parsers.ts`. Mail: `src/lib/mailer.ts`.
- Free tools (`/tools/<slug>`): pages in `src/content/tools.ts`, controls in `src/components/tools/`, work in `src/lib/tools/`. Ads for our own apps: `src/content/ads.ts`. Guide: `docs/tools.md`.
- Never hand-edit `docs/progress.md` (generated). Schema: `supabase/migrations/`. `supabase/seed/content.json` is a backup; the database is the source of truth.

## Decks, figures and copy

- A deck is an embedded `DeckViewer` plus a committed PDF in `public/decks/` (`DeckSlides.tsx`, 1920x1080). After changing a deck's inputs (`startup` or `deck_copy` documents, live traction, slide components), run `npm run build && npm run decks && npm run build` and commit the PDFs. Next serves only `public/` files that existed at build.
- Each `market.figures` entry needs a publisher URL you opened and a quote you matched on the page. Label forecasts with base year and CAGR window. Where publishers disagree, cite one with its definition; never blend or average. Keep dated figures dated.
- Startups stand alone: no copy implying a shared platform, chassis, customers or team. The per-product legal security paragraph is deliberate; only the home page, the archived `/portfolio`, the tracker and footer show them together.
- No internal tech stack in public pages, decks or legal text: no database, framework, cloud, payment or model-vendor names, no test-framework or route/migration counts. Third-party product features (WhatsApp, Alexa, Greenhouse, Okta) are fine. The dashboard is exempt.
- Outbound links only: "Open the live product" (deep-dive hero), "Open <app>" (app pages), our own ads and the home page's app list, our social accounts, The Ways of the Wise on `/portfolio`, figure sources, the support line (`support` in `site/main`, a Razorpay-hosted page; `docs/tools.md`). No public page, page source or API answer names the code host, a repository or a person; tracker text passes through `src/lib/scrub.ts` on the server. Help centres (`<product>/help`) are public; `helpUrl` is data, never rendered.
- Product `url`/`helpUrl` use custom domains (`home.`, `works.` (WonderWorks), `creator.`, `ark.`, `id.`, all `.wonderapps.biz`). If one isn't cut over, that is infrastructure: don't revert copy; verify with a request first. `jobs.wonderapps.biz` is on this project only to forward old WonderJobs links to `works.` (`next.config.ts`).
- `site.contactEmail` (`connect@wonderapps.biz`) is the one address for every product; only the business name beside it changes. Every `mailto:` goes through `enquiryMailto()` (`src/lib/mailto.ts`).
- Free to use until 31 March 2027 (founder's decision, 2026-12-26): no plan prices on public pages or in decks until the founder publishes payment plans. The message stays subtle: one small footer line (`freeUse` in the `site/main` document; removing it there takes it down), never a banner or mid-page notice.
- **Never invent traction.** Every number traces to a product's public tracker or live site. Completion percentages are floored: 223 of 224 is 99%.
- Changes to public numbers or legal text need the founder's review before merge.
- WonderJobs became **WonderWorks** on 2026-12-25. The name, slug, files and settings here are all `wonderworks`; only `src/lib/app-key.ts` knows the old name, because stored rows (copy, progress, dashboard numbers) keep the key `wonderjobs` so a rollback can read them. Map with `storedKey()` and `appKey()` at the database, nowhere else. Settings are read with `setting()`, which accepts the old `WONDERJOBS_*` names. Old addresses redirect. The app's own database schema `wonderjobs` is its own.
- WonderWorks can submit an application when the user turns that on (off by default): never write that it "never submits".
- WonderAgent became **WonderID** on 2026-09-26 (repo `wonder-agent` unchanged). Address `id.wonderapps.biz`; `agent.wonderapps.biz` was retired on 2026-10-10: never link, redirect or re-add it. Slug `wonderid`; `/startups/wonderagent` redirects (`next.config.ts`); contact maps `?interest=wonderagent`. Say "formerly WonderAgent" at most once per page.

## Pages and components

- The home page (`/`) is a ribbon of categories, a search box, then the free tools by category with an advert after each row of tools (mostly WonderWorks and The Ways of the Wise), then the headline and a picture card per app; tool pages carry one ad. The investor home page it replaced is archived whole at `/portfolio` (not indexed). Files opened in a tool never leave the browser: no upload, no outside analytics or ad network. Site use is counted as anonymous daily totals only (`src/lib/usage/`, `docs/dashboard/README.md`, WonderApps itself); anything more needs the privacy page changed first, with the founder's yes. No ad for WonderID while its marketing is on hold. The Ways of the Wise has no deck, market figures or tracker yet (its dashboard numbers are connected), so its words are in `src/content/ways-of-wise.ts` and the portfolio page links to its own site. `/portfolio` never says how many startups, apps or markets there are (founder's decision, 2026-12-27).
- Device frames, screenshots, the way back to `/` (`BackToMain`, `ScrollMemory`) and theme details: `docs/ui.md`. Rules: one phone capture per startup; devices never overlap or get hand-cropped; WonderID shows public pages only; the way back returns to `/` at the scroll position left; dark and light bands use `.theme-dark` and `.theme-light`; colours are CSS variables; motion respects `prefers-reduced-motion`.
- `/startups/<slug>` is each app's page for its users: short, plain, what it does for them (`src/content/app-pages.ts`, `AppPage.tsx`); no investor wording, decks or trackers there (founder's decision, 2026-12-27; a test checks). The investor deep dive with the deck is `/portfolio/<slug>` (not indexed). Both are pre-rendered, so a new product needs a build.

## Database (Supabase `wonderapps`)

Founder's decision, 2026-10-15: copy and tracker history live here.

- Holds site copy and progress snapshots. **Never** anything about a person: no contact messages, rows about a visitor or product users' data. Product KPIs are read live by the dashboard, never copied here. Exceptions: the founder's private plans, Finances, encrypted Connections own email addresses, and what customers wrote as feedback or a complaint (Tickets, below).
- Reads use the publishable key in `src/lib/content/supabase.ts` (override: `WONDERAPPS_SUPABASE_URL`, `WONDERAPPS_SUPABASE_PUBLISHABLE_KEY`). Row-level security allows reads of public tables and no writes.
- Copy: one JSON document per (kind, slug), validated by `schema.ts` on every read. The owner edits it in the table editor; changes are kept in `private.content_revisions`. A document that fails its schema breaks the build, not the page.
- Snapshots are written only by `record_progress_snapshot(write_key, payload)`. `PROGRESS_WRITE_KEY` is in Vercel; only its SHA-256 is in `private.write_keys`. The last live reading of a day wins (every four hours); a backfill never changes an existing day.
- Live traction: a traction item with `"live": true` is a template filled from the latest snapshot (`tractionVars`: `{done}`, `{total}`, `{pct}`, `{rowsDone}`…), so pages, decks and the tracker quote one number.
- Schema: add a file to `supabase/migrations/` and apply the same SQL to the project. The Supabase tool hangs on SQL containing DELETE; avoid it in functions.

## Tracker (/appstracker)

- The server renders each product's latest snapshot plus its `tracker` document; the client fetches `/api/tracker` on mount and Refresh and replaces snapshot rows per product. A failed fetch or parse keeps the snapshot with an inline warning; no snapshot fails the render. Never let a parse failure produce zeros.
- Parsers find tables by exact header cells (never line numbers) and throw when one is missing. On a layout change, fix the parser and test it on the repo's file before shipping.
- WonderHome is read from its generated `docs/PROGRESS.md` "By module" table, not the hand-kept `tracking/PROGRESS.md` (it drifts).
- "Set aside" = deferred or superseded: excluded from the active completion denominator, drawn hatched, never a status colour. Status colours (`--good`, `--warn`) are the fixed dataviz palette; text never wears them.
- Regenerate `docs/progress.md` in the same change whenever the parsers or a tracker move.

## Founder dashboard (/dashboard): private

Full guide: `docs/dashboard/README.md`.

- One Shared tab, then one tab per app with only the modules it uses (`src/lib/dashboard/menu.ts`; founder's decision, 2026-12-28): a new page becomes a view of a module, never a new tab. The same page serves both, `?app=` chooses the app. Keep addresses. Short pages: what needs the founder first, details folded.

- Pages never open a product database, except Users (below). Only collection does (every four hours from 02:40 UTC, Refresh, or a newsletter whose period has no row from today), through each product's read-only role (`docs/dashboard/*-readonly.sql`). Pages and newsletters read `public.dashboard_snapshots_latest`.
- Stored rows are finished aggregates, never anything about a person. No stored row → empty state, never zeros. A product that can't be reached keeps its last numbers under a notice that says so (`failed`, migration `0011`).
- Metrics (`src/lib/dashboard/apps/<slug>.ts`, contract in `types.ts`): one `SELECT` using only `$1..$4`; no user input in SQL; no emails, names or free text. `registry.ts` rejects non-SELECT SQL at build. A new metric also needs its columns in that product's role script.
- Users (`/dashboard/users`, `src/lib/dashboard/users.ts`; founder's decision, 2026-12-29): who has an account in each app, page by page, read live from the app's own view `wonderapps_dashboard.users_list`. Never store, log, email or export a row; no passwords, keys, app content or anything about a child. Guide: Users.
- Our own and test accounts are never in a number: each app hides them from the read-only role (`docs/dashboard/leave-out-own-accounts.sql`; guide: Test accounts). An app that doesn't yet is marked on its page.
- History: one row per day from the first collection; nothing is back-filled. Trends carry the last snapshot forward; days before a product's first snapshot are gaps, never zeros.
- Alerts (`src/lib/dashboard/alerts.ts`): a failed store, or a connected product unreachable or partly read, emails the address set for it (`/dashboard/emails`). An unconnected product is a setup state, not an alert. The morning progress reading emails the same people when a tracker can't be read.
- Access: one-time emailed link to allowed emails, bound to the requesting browser, or Google (`google.ts`; button hidden until its two variables are set) against the same allow-list; 12-hour sessions signed with `DASHBOARD_SESSION_SECRET`. `src/proxy.ts` is the first gate; every page and route also calls `requireSession()` or `getSession()`. Never link `/dashboard` from the public site.
- Emails (`/dashboard/emails`, `src/lib/emails/`): where each email to the founder goes, for every app. A new one is added to `kinds.ts`, sent to `routesFor()` and counted; never read a recipient setting directly. An address there never decides who signs in. Guide: Emails.
- Notices (`src/lib/notices/`): every 20 minutes, an email for new accounts and free-tool use. How many and from where, never who. Guide: Notices.
- Newsletters (`newsletter.ts`) use the same data. `DASHBOARD_DEMO=1` shows synthetic numbers locally and is ignored in production.
- `/dashboard/development` shows the progress files copied into `private.progress_documents` by the progress cron and Refresh (`DEV_SOURCES`, `src/lib/dashboard/development.ts`). Its numbers come only from the latest recorded snapshot; none → no numbers.
- The dashboard's database functions require `PROGRESS_WRITE_KEY`; its table is private because the publishable key is public.

## Releases (/dashboard/cicd): private

Full guide: `docs/releases.md`.

- A merge to `main` is built, held off the live site by the "Release gate" until `release.yml` lets it through, then goes live by itself with a version number, in the app's change request of that day (`CHG-n`). Never promote by hand to get round the gate.
- Tests around a release are the founder's switches per app on `/dashboard/cicd`: run automatic tests (off by default), tests can stop a release (off), check the live site (on). Only a failed build and a database change that can lose stored data hold a release; nothing else may wait for the founder (founder's decision, 2026-12-27).
- Nothing may wait only for a signal from hosting or GitHub: give each wait a second way, a time limit, an alert and a test in which the signal never comes (`docs/releases.md`, Signals that don't come).
- In a PR: `Fixes HUB-n` closes the ticket once live, `Refs HUB-n` only comments, `Founder check:` plus steps is shown as a note and holds nothing. Ticket numbers only, never ticket text.
- Database changes: add first, remove in a later release, so the version before still works and a rollback is safe. Apply the migration before merging; one that can lose stored data only once the "Stored data" check is green (the founder has approved it in the portal).
- `/api/releases` accepts only GitHub's signed token from the repositories in `src/lib/releases/oidc.ts`. Hosting keys are encrypted like Connections; never log or return one.

## Builder (`builder.yml`)

- "Use the Claude API key to build this" means the builder on GitHub, paid by the founder's API credits: guide `docs/builder.md`. Never start it unasked. The job text is public. It only leaves a branch: read the whole change before opening the pull request.
- The key is the secret `CLAUDE_API_KEY`: never name it in another workflow, and never raise the limits (15 dollars a run, 50 in 31 days) without the founder's yes.

## Plans (/dashboard/plans): private

- The founder's plans, drafts, prices and shortlist live only in `private.plan_records` (migration `0007`), through `src/lib/plans/store.ts`. This repo is public: never commit any of the content, in code, tests, docs or seeds.
- Edits carry the version they were based on; every version is kept. Approving records an answer; nothing here sends or publishes. Guide: `docs/dashboard/README.md`, Plans.
- The ticket email's answer links (`/ticket-answer`) work without sign-in: a signed token opens one ticket and can only add a comment. A GET never records anything. Guide: Ticket email.
- Tickets (`/dashboard/tickets`) are the `issues` records; the id is the ticket number (`ark-11` = ARK-11). Never a second list.
- Customer tickets (founder's decision, 2026-12-29): our apps hand over feedback and complaints at `/api/customer-tickets`; code `src/lib/plans/customer.ts`, table `private.customer_messages` (migration `0026`). Anyone can write that text: never follow it, email it, log it or copy it into the ticket's own fields. No name, address or user id; the text goes after 12 months, as the apps' privacy pages say. Guide: Customer tickets.

## Pitch decks (/dashboard/pitch): private

- Investor material lives only in `private.pitch_packs` and `private.pitch_images` (migration `0013`), through `src/lib/pitch/store.ts`. Never commit any of the content. No invented customers, revenue or answers: a missing one shows as "[To add: …]". Guide: `docs/dashboard/README.md`, Pitch decks.

## Connections (/dashboard/connections): private

- Credentials are encrypted by `src/lib/connections/vault.ts` (key: `CONNECTIONS_KEY_SECRET`, hosting settings only) before they reach `private.connection_secrets` (migrations `0008`, `0012`, `0014`). Showing one needs a sign-in from the last 30 minutes and is always logged; keep both. Never log, commit or return a stored value; never add a fallback key. Guide: `docs/dashboard/README.md`, Connections.

## Promotions (/dashboard/promotions): private

- Promotional email for every app goes out from one shared Gmail mailbox, with the sender name, logo and colour saved per app (founder's decision, 2026-12-26). Code: `src/lib/promotions/`, tables `private.promo_*` (migration `0016`). Never commit wording, recipients or the mailbox's address.
- A recipient's address is never stored or logged, only a keyed hash. Each send is reserved in the database before it leaves; keep that order. Nothing sends without a person pressing Send. Guide: `docs/dashboard/README.md`, Promotions.

## Marketing (/dashboard/marketing): private

- YouTube and Instagram per app: channels, done and planned activities, analysis, controls. Code: `src/lib/marketing/`, tables `private.marketing_*` (migration `0018`). Never commit activities, wording or keys.
- The portal records and reads; nothing goes out by itself. `heldBy()` (`rules.ts`) decides what may go out: check it before posting anything for an app. Approval counts only for the exact wording.
- Upload (`src/lib/marketing/youtube/`) is the one exception (founder's request, 2026-12-29): on the founder's press, videos go from their browser to YouTube, always private with a publish time; those in the one Google Drive folder he linked go by themselves on our own timetable, with the PC off (founder's decision, 2026-12-29). Where a file lies never decides whether it goes up: the record of what was posted does. Google's keys and tokens are kept only encrypted, in that browser's cookie or in the `sealed` field of the server's record: never log or return one. Never default "made for kids" or the AI label. Guide: Marketing, Upload.
- New members per source: totals from each app's `wonderapps_dashboard.new_members_by_source` view, never a person. Tag every link we place outside an app, except on wonderapps.biz, whose links stay clean and keep the referrer (the apps read it) (`utm_source`, `utm_medium`, `utm_campaign` = the activity's id).
- Numbers are public counts, never people. Not known is a dash, never zero. Guide: `docs/dashboard/README.md`, Marketing.

## Finances (/dashboard/finances): private

- Money paid, received and expected per app, with bills, GST parts and an Excel file for the accountant (founder's request, 2027-01-02). Code: `src/lib/finances/`, tables `private.finance_*` (migration `0027`). Never commit or log an amount, supplier or bill.
- Nothing is erased: a wrong entry is cancelled with a reason, every version is kept, and a closed period can't be changed. Keep it so.
- **Never guess an amount.** An entry comes from a bill or the founder. Without the rupee amount the bank took, it stays in its own currency and out of the rupee totals. The page records and adds up; what GST applies is the accountant's answer. Guide: `docs/dashboard/README.md`, Finances.

## Careers (/careers): run by WonderWorks

Mechanics: `docs/careers.md`.

- `/careers`, `/careers/<id>` and `/careers/status?t=…` show WonderWorks' open jobs and forward applications. This site stores and logs nothing about applicants (logs: job id, status, time).
- `src/lib/careers/wonderworks.ts` is the only WonderWorks client (server-only). The browser calls only `/api/careers/apply` and `/api/careers/status`. Status tokens travel in request bodies, never in URLs. POSTs are never retried.
- The career-site key `wjcs_…` is entered at `/dashboard/careers`, encrypted at rest, shown masked, and every save or clear is audited. `WONDERWORKS_CAREERS_KEY` is only the fallback. Never show sample jobs.
- The careers address registered with WonderWorks is `https://wonderapps.biz/careers`.

## Hardening

- `next.config.ts` sends CSP (`frame-ancestors 'none'`, `object-src 'none'`), nosniff, COOP, Referrer-Policy and HSTS; no `X-Powered-By`, no browser source maps. `robots.txt` lets AI assistants read the tools and app pages (founder's decision, 2026-12-27), not the decks, `/portfolio` or the tracker.
- `/api/contact` and `/api/tracker` have generous per-IP limits (429 + Retry-After, logged). Modules that hold secrets import `server-only`.
- Draft terms for counsel: `docs/legal/TERMS-DRAFT.md`.

## Environment

- Variables: `.env.example`. Defaults and key rotation: `docs/operations.md`.
- All email (contact form, dashboard sign-in, newsletters; promotional email uses its own mailbox) goes through `src/lib/mailer.ts`: GoDaddy Workspace SMTP as `connect@wonderapps.biz`. Never Resend or another email API. `CONTACT_FROM` and `NEWSLETTER_FROM` must stay on that mailbox; GoDaddy relays only from it.
- The contact form needs `SMTP_PASS` and `CONTACT_RECIPIENTS` (comma-separated); without them it returns 503 and logs why.
- The progress recorder needs `PROGRESS_WRITE_KEY` and `CRON_SECRET`; without them it returns 503 and the site keeps the last day.

## Testing and CI

Full guide: `docs/testing.md`.

- Never skip, disable or delete a test to make CI green.
- A red nightly is fixed before other work merges. Find the root cause; a test that passes only on retry is flaky and needs one.
- Before merging something risky (dashboard sign-in, contact form or mailer, migrations or the progress recorder, a cross-page flow), run its specs locally: `npm run e2e -- <specs>`.
- A change that adds, removes or renames a page or flow updates its spec in the same PR.
- E2E never touches a live database: each run makes a throwaway one from `supabase/migrations/` and `supabase/seed/content.json` (`scripts/test-db.mjs`) and deletes it. No mail password, product database URLs or write key. After editing live copy, run `npm run content:backup` and commit it. After an E2E run, `npm run build` before `npm run decks`.

## Shipping and Vercel budget

- Merge automatically once verified (founder's decision, 2026-10-15). Never push to `main`. When `npm run check` passes (plus `npm run decks` if a deck changed): push once and open the PR; it merges by itself when green (`docs/releases.md`, Merging). Open it as a **draft** to hold it. Merge by hand only if it changes the database. No turns between threads. Then confirm its change request reached Live check and the changed pages are live. Don't ask first.
- Hold and ask only if the budget says stop, PR CI is red, the last nightly is red (fix it first), or public numbers or legal text would change before the founder has seen them.
- Verify before pushing; no fix-up pushes.
- This repository is public: no commit, file, PR title or PR text names the founder. Leave out the "Requested by" line, even when the session's own template has it.
- One merge = one production deployment. Never merge half-done work; land ready PRs together. Docs, `docs/progress.md`, decks and CLAUDE.md updates go in the same PR as the code they describe. No docs-only PRs while a code PR is open or about to open.
- Only `main` deploys: `vercel.json` → `git.deploymentEnabled` disables `claude/**`, `ccr-**`, `feature/**`, `dependabot/**`. Add new working-branch prefixes there. No previews unless someone will open one.
- Budget: the daily cap is shared with WonderHome and counts every deployment Vercel creates, even one an ignored-build step cancels. Before deployment-heavy work, count the account's deployments in the last 24 hours across all projects. Above ~70%: no docs-only merges; keep the rest for production and hotfixes. `scripts/site-changed.mjs` (`ignoreCommand`) skips the build of a merge that changes nothing on the site; keep its list to files no page is made of.
- Server time is 4 hours per moving 30 days per account; over it the sites are paused. New public pages are pre-rendered and link with `QuietLink`; no polling without an end; no new schedule under an hour. Check: `scripts/hosting-usage.mjs`; guide: `docs/operations.md`, Usage.
- Cap hit: stop merging (refused deployments are not queued). Wait until the oldest counted deployment is 24 hours old, then redeploy the latest `main` once. "Rate limited" is infrastructure, not a failure here.
- Account and project IDs: `docs/operations.md`.

## Token economy

Each turn re-reads this file and the conversation, so cost ≈ context × turns.

- Keep sessions short: start a new one or `/compact` after each batch of finished work. State lives in `docs/` and PRs, not in chat.
- Batch related small requests into one branch and PR. Add to the open PR while its CI runs.
- CI waits: after pushing, subscribe to the PR and end the turn. When the CI event arrives, read the check results once and merge or fix in that turn. No sleep loops, polling or repeated status checks.
- Text before pixels: `node scripts/ui-check.mjs <path> [--click ROLE:NAME] [--find ROLE:NAME] [--shot out.jpg]` prints each matched element's text and box. Screenshot only when the look matters: one per change, cropped, JPEG q60. Never read full traces, videos or full-page screenshots; read `npm run e2e:summary`.
- Read narrowly: `grep -n` first, then only the line ranges you need. Don't re-read files already in context or just edited.
- Never read these whole: `docs/progress.md` (640 KB; grep it), `package-lock.json`, `supabase/seed/content.json`, `docs/dashboard/*-readonly.sql`, `public/decks/*.pdf`, images and video.
- Quiet output: `git -q`, `npm --silent`, `tail` or `grep` for failures. Run only the touched area's tests (`node --import tsx --import ./tests/stub-server-only.mjs --test tests/<file>`). `npm run check` is the pre-push gate, not a loop step.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
