# Founder dashboard

One private page at `/dashboard` that shows activity across all five products, plus a weekly
and monthly emailed briefing. **WonderApps collects each product's numbers into its own
database every four hours and the dashboard reads them from there** (founder's decision, 2026-10-18).
Collection reads each product through a read-only connection you control and stores only the
finished aggregates, never anything about a person. Only the Users page shows people, and it stores nothing. The public engineering tracker history
(`progress_snapshots`) is kept too and drives the development trends and the newsletter's
build-progress section.

```
/dashboard                 Home: what needs the founder first, then totals and product cards; trends folded
/dashboard/wonderapps      this site itself: visits, sources, pages, free tools, clicks to the apps
/dashboard/<product>       one product: headline KPIs, trends, funnel, retention, revenue, AI, health
/dashboard/users           who has an account in each app, page by page (`?app=` for one app)
/dashboard/plans           go-live and go-to-market plans, drafts, prices, shortlist, documents, backlog
/dashboard/tickets         bugs and feature requests, each with a ticket number (/dashboard/tickets/<number>)
/dashboard/tickets/board   the Kanban board: one column per status
/dashboard/tickets/map     what blocks what, and what to clear first
/dashboard/finances        money paid, received and expected, per app and together; /audit has GST and the accountant's file
/dashboard/emails          every kind of email the apps send the founder, and the address each goes to
/dashboard/newsletter      preview any period, send a test, send to the list, see the schedule
```

## The menu

Founder's decision, 2026-12-28: one Shared tab, then one tab per app (`src/lib/dashboard/menu.ts`, drawn by `DashNav.tsx`).
The tabs are a row of marks on a phone and a sidebar on a computer. An open tab shows its modules, and a module with
more than one view switches them at the top of the page (`PageSwitch`).

- Shared: Overview, Tickets, Releases, Marketing, Plans, Finances, Website (this site's own use) and Settings, across every app.
- An app: Overview, Tickets, Releases, Marketing, Plan, Finances and Settings, about that app alone, and only what it uses
  (`APP_TABS`): Careers is WonderWorks', WonderID has no Marketing while that is on hold, The Ways of the Wise has no
  Build progress.
- The same page serves both: `?app=` chooses the app (`/dashboard/tickets?app=works`), by any of its names
  (`appTab()`: `works`, `wonderjobs`, `wonderworks`). Without it, or with `hub`, the page is Shared. A ticket, a deck
  and a tracker belong to their app by their address.
- Addresses never change with the menu: emails, the app projects and scheduled checks link to them.
- Pages taken off the menu (`MORE`: Blockers, Backlog, Shortlist, Build progress of all apps) work as before and are
  listed at `/dashboard/more`, under Settings. To bring one back, move its line into a module. A test fails when a page
  can't be reached. A new page becomes a view of a module, never a new tab.

Pages open with `PageHead`: the name, at most one short line, and its controls. Every overview starts with "Needs you"
(`NeedsYou.tsx`: tickets, marketing, numbers); something that couldn't be read says so, never "nothing". Then Shared has
one row per app (`AppsTable.tsx`) and an app one tile per module (`AppGlance.tsx`). Long parts are folded (`Fold` in
`parts.tsx`), and the ticket list shows 15 until "Show all".

## How the numbers get here

1. Each product keeps its data in its own Postgres (Supabase). You create a role there,
   `wonderapps_dashboard`, with `docs/dashboard/<product>-readonly.sql`. The role can only
   `SELECT`, only the columns the metrics need (never emails, names or content; the one exception is the view behind Users), and every
   session is read-only with an 8-second statement limit.
2. You put that role's **pooled** connection string in Vercel as `<PRODUCT>_DATABASE_URL`.
3. Collection (`src/lib/dashboard/store.ts`) runs the fixed queries in
   `src/lib/dashboard/apps/<product>.ts` for five periods (last 7, 30 and 90 days, the last full
   week and the last full month). They take only a date window and a time zone and return
   **aggregates**. The results are stored as today's row per product and period in
   `private.dashboard_snapshots` (migration `supabase/migrations/0004_dashboard_snapshots.sql`).
4. Collection runs **every four hours** (Vercel Cron, `/api/cron/dashboard`, from 02:40 UTC / 08:10 IST,
   before the newsletters), whenever you press **Refresh** at the top of the dashboard (overwrites
   today's rows), and before a newsletter is sent if its period has no row from today.
5. Every page and the newsletter preview read only the stored rows, through
   `public.dashboard_snapshots_latest`, and show "as of" the time they were collected, with the
   window they were computed for.

The table is in the database's private schema because the publishable key is public. It can be
written and read only through `public.record_dashboard_snapshot` and
`public.dashboard_snapshots_latest`, and both require `PROGRESS_WRITE_KEY` (the same key the
progress recorder uses). Without the key (local runs, the E2E server) pages show "No numbers to
show yet" instead of figures; `DASHBOARD_DEMO=1` still shows synthetic numbers locally.

A product whose variable was unset at collection shows "Not connected"; one that couldn't be
reached keeps its last numbers under a notice saying when they were read and when the attempt
failed ("Unreachable" with no numbers only if it was never read); a single failing metric is listed without breaking the page.

### History and alerts

Each day's last collection is kept, so the overview shows people with an account and monthly active
people day by day per product, and every product page its headline numbers over time
(`public.dashboard_stat_history`, migration `0005_dashboard_stat_history.sql`, which returns only
the single-number results of the rolling-7-day rows). Totals read as they stood each day; range
numbers as the 7 days to each day. History starts with the first collection and is never
back-filled; until two days exist the cards say so.

If the daily run can't store the numbers, or a connected product is unreachable or only partly
read, the addresses in `DASHBOARD_ALLOWED_EMAILS` get one email that day
(`src/lib/dashboard/alerts.ts`). Only the morning run emails; the later runs carry `?run=` and stay quiet. Each product is stored as soon as it has been
read. One that takes more than 100 seconds counts as not reached, so it can't cost the others their numbers. A product is also left alone after two queries that ran out
of time, and one marked `oneAtATime` is read one query at a time. A product that was never connected doesn't trigger it.

The morning progress reading (`/api/cron/progress`) does the same when a product's public tracker can't be read or stored: the public pages keep the last good figures, so the email is the only sign. The footer's "as of" date is the oldest of the products' last readings.

When WonderWorks reaches its monthly AI limit, every dashboard page opens with an alert
(`src/lib/dashboard/ai-limit.ts`), as of the last collection. It follows the product's own `limit_reached_at`
mark, which clears when an admin changes the limit or a new month (India time) starts. WonderWorks emails its own admins. The numbers come from
`wonderapps_dashboard.ai_limit_status`, a view WonderWorks adds itself; its metrics are `optional`, so
until the view exists they are left out rather than failing.

WonderWorks' searches without an account come from its own view `wonderapps_dashboard.visitor_searches` (`day`, `module`,
`searches`, `found_nothing`): daily totals, never the words or the visitor. The count starts on 30 December 2026, because
the first day was the app's own tests; before that the page shows no value, not zero.

How members use Skill Up, WonderWorks' courses, is a folded section at the foot of the Overview (`SkillUpFold.tsx`) and a
section of WonderWorks' page. The metrics are in `src/lib/dashboard/apps/wonderworks-skillup.ts` and read eight views that
WonderWorks adds itself, `wonderapps_dashboard.skill_up_status`, `_periods`, `_days`, `_funnel`, `_courses`, `_findings`,
`_topics` and `_wanted`. They hold finished totals that its server works out every four hours with the same code as its own
admin page, Courses → Analytics, so change a definition there, not here. Never who, and never what anyone typed. The
period totals exist for 7, 30 and 90 days ending today, so the newsletters' weeks and months get no number. Daily records
began in late December 2026: the page says from which day a period is counted, and shows the time before only when all of
it was recorded. All are `optional`: until a view exists its numbers are left out, and the section says so.

**Refresh** also has WonderWorks work them out at that moment (`src/lib/dashboard/fresh-count.ts`): it reads a key from
`wonderapps_dashboard.skill_up_ask`, calls `POST /api/skill-up/totals`, and only then reads WonderWorks' numbers. The key
allows that count and nothing else; it is read each time and never stored, logged or shown. When the count fails the last
totals stay, the message beside the button says so, and the section always gives the time they were counted. The timed
reading never asks.

A metric of the kind `table` gives rows of words with any number of numeric columns; like every label, a row never holds a
person or an address.

## Setup (once per product)

1. Open the product's database SQL editor and run `docs/dashboard/<product>-readonly.sql`
   after replacing `<<set-a-long-random-password>>`.
2. Copy the **connection pooler** URL for user `wonderapps_dashboard` (Supabase: Project
   Settings → Database → Connection pooling; the user is `wonderapps_dashboard.<project-ref>`).
3. Vercel → WonderApps → Settings → Environment Variables: add `<PRODUCT>_DATABASE_URL`.
   | Product | Variable |
   |---|---|
   | WonderHome | `WONDERHOME_DATABASE_URL` |
   | WonderWorks | `WONDERWORKS_DATABASE_URL` |
   | Wonder Creator | `WONDERCREATOR_DATABASE_URL` |
   | WonderArk | `WONDERARK_DATABASE_URL` |
   | WonderID | `WONDERID_DATABASE_URL` |
   | The Ways of the Wise | `WAYSOFWISE_DATABASE_URL` |
4. Redeploy. Open `/dashboard/<product>`; it should say **Live**.

If new tables are added to a product later, add them to its SQL file, re-run it, and add a
metric. Metrics that read a table the role can't see show as "couldn't be read".

### Product-specific notes

- **WonderWorks** keeps almost everything in one JSON document per account, which holds career
  profiles and drafts, so its role is *not* granted that table. `wonderworks-readonly.sql` instead
  creates a private schema `wonderapps_dashboard` of views that emit only ids, timestamps, enum labels
  and numbers. **Run that script as `postgres` (the table owner)**; it checks. Test or demo accounts
  can be excluded by inserting their ids into `wonderapps_dashboard.excluded_accounts` (the script shows how).
  The JobsLake metrics need that product's migration 0007 applied; until then two metrics show as unavailable.
- **WonderArk and WonderID** need nothing special beyond the script.
- **The Ways of the Wise** is used by children, so its role can read no table at all: only finished totals, in the views
  listed at the top of `src/lib/dashboard/apps/waysofwise.ts`. That project owns the views and the role; there is no script here.
- To connect an app whose database only its own project can reach, no password has to be sent: make a long random one on
  this side, send that project only its SCRAM fingerprint (`alter role … password 'SCRAM-SHA-256$…'` accepts one), and save
  the connection string here as a sensitive value.
- **No billing data exists yet** for WonderWorks, Wonder Creator and The Ways of the Wise (free today), so they show no revenue; WonderHome,
  WonderArk and WonderID derive MRR/ARR only from real subscription amounts.
- Metrics that need data a product doesn't store (AI cost on WonderHome, region on WonderID, and so on) were left out
  rather than guessed. Each module header states what it assumes.

### Test accounts

No number may include our own or test accounts (founder's decision, 2026-12-28). The rule is the same for every app and
works inside the app's own database, so no query here has to remember it:

1. The app's own migration makes the view `wonderapps_dashboard.left_out` (`id text`, `kind text`): the ids of every
   person who is staff or an administrator, uses a reserved test domain, matches a pattern in the private table
   `wonderapps_dashboard.own_addresses`, or is in `excluded_accounts`; and every household, business or tenant that is demo
   or sandbox, or has no member left who counts. Patterns are typed into the live database, never into a repository.
2. `leave-out-own-accounts.sql` then makes the dashboard's role blind to those rows, in every table it can read. Run it
   again whenever the app's `<slug>-readonly.sql` was run.
3. `new_members_by_source` uses the same view, so New members and the new-account emails follow the same rule.

A row is hidden when any person, account or parent row it points to is left out, so what our people did in a real
household is hidden while the household stays. A row that points to nobody is hidden too, and its
table is listed until someone writes down what it is (`left_out_marks`, explained at the top of the script).

The portal asks each app how many tables still need such a decision (`left_out_check`). Until that is none, the app's numbers
say "Includes test accounts", also in the newsletter. From the first day that is none, earlier days are no longer drawn in
the trends, because they were counted with those accounts (`src/lib/dashboard/own-accounts.ts`); the stored rows stay.
WonderWorks' monthly AI limit stays the whole bill. YouTube and Instagram count views themselves; ours can't be told apart.

## Users

Founder's decision, 2026-12-29: the portal lists who has an account, with everything useful an app knows about them.
`/dashboard/users` is a view of Overview, in Shared (all apps together) and in each app's tab. It has 25 people a page, a
search, three orders, and every detail of a person when the row is opened. All apps together ends at page 40; one app doesn't.

- It is read live (`src/lib/dashboard/users.ts`, `POST /api/dashboard/users`) and kept nowhere: not stored, logged, emailed or
  exported, so an account deleted in an app is gone here too. The search travels in the request's body, never in an address.
- Each app makes one view in its own migration, `wonderapps_dashboard.users_list`: `id`, `name`, `email`, `sign_in_method`, `source`,
  `plan`, `status` (text), `joined_at`, `last_seen_at` (timestamptz) and `details` (jsonb, a flat object of plain labels and
  simple values, shown as written). One row per account. What an app doesn't store is NULL and shows as "Not known".
- Never in it: passwords, tokens, keys, IP addresses, what people write or keep in the app, or anything about a child (The Ways of
  the Wise: the parent's account only). `toUser()` drops details whose label looks like a secret, as a second guard.
- An app may hold back the name and address of someone who joined with Google (Google's rules tie their use to what the app's
  privacy page says). Such a row reads "Hidden, joined with Google".
- The view must leave out `wonderapps_dashboard.left_out` itself: it runs with its owner's rights, so the script below doesn't
  filter it. Only the role `wonderapps_dashboard` may read it, and it gets no right on the tables behind it.
- It can list everyone, those who joined in the last 7, 30 or 90 days, or those seen in the last 30 (`?show=new&range=7d`,
  `?show=active`). The numbers in the Overview's table open it that way. The Overview counts activity inside the app and, for
  WonderArk and WonderID, new businesses, so the two can differ; the page says so.
- The number cards on an app's page open what is behind them (`src/lib/dashboard/stat-links.ts`): people open this list,
  every other number its own page (`/dashboard/<app>/<number>`) with what it counts and how it moved day by day.
- An app without the view, or one that can't be reached, says so by name; it never counts as zero.

## Access

Sign-in is a **one-time emailed link** or **Google**, with no passwords. Both check the same allow-list.

| Variable | What it does |
|---|---|
| `DASHBOARD_ALLOWED_EMAILS` | The only addresses that can sign in. Remove one and its sessions stop working on the next request. |
| `DASHBOARD_SESSION_SECRET` | 32+ random characters (`openssl rand -base64 48`). Signs sessions and links. Rotate it to sign everyone out. |
| `DASHBOARD_GOOGLE_CLIENT_ID`, `DASHBOARD_GOOGLE_CLIENT_SECRET` | Optional. The Google button appears only when both are set. |
| `DASHBOARD_SESSION_VERSION` | Optional. Change it to sign everyone out without rotating the secret. |
| `SMTP_PASS` (and optional `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`) | The WonderApps mailbox the contact form uses; also sends the sign-in links and newsletters. |

What protects it:

- **Allow-list, checked on every request**, not only at sign-in.
- **Links are bound to the browser that asked.** The link carries a hash of a random value
  stored in an HttpOnly cookie in that browser, so a forwarded or intercepted link is useless
  elsewhere. Links last 30 minutes, because the mail server sometimes
  holds an email back for several minutes, and opening one uses it up.
- **The same answer for everyone.** Asking for a link never reveals whether an address is
  allowed (same response, same timing, same cookie).
- **Google only proves who someone is.** The server runs the code flow with PKCE, state and nonce,
  each tied to a 10-minute HttpOnly cookie. It asks for the address only and stores nothing. It
  accepts Gmail and Google Workspace addresses; anyone else uses the email link.
- **Sessions are 12 hours**, signed (HMAC-SHA256, key derived per purpose so a link can never
  be replayed as a session), HttpOnly, Secure, SameSite=Lax, `__Host-` prefixed in production.
- **Two gates.** `src/proxy.ts` redirects unauthenticated requests, and every page and API
  route checks the session again, so bypassing one still exposes nothing.
- **State-changing requests** (send, sign out) require a same-origin `Origin` header.
- **No indexing or caching.** `noindex`, `Cache-Control: no-store`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, and `/dashboard` is disallowed in `robots.txt` and not linked
  from the public site.
- **Verified database connections**: encrypted, and only to a server whose certificate the databases' host signed
  (`src/lib/dashboard/db-tls.ts`; `<PRODUCT>_DATABASE_CA` replaces that certificate for one app). It ends on 26 April 2031.
- **Least-privilege data access**: a read-only role limited to named columns, read-only
  transactions, statement timeout, `SELECT`-only queries enforced in code, no user input in SQL,
  labels that look like email addresses are blanked before display.

Rate limits on sign-in are per serverless instance (a speed bump); the boundary is the signed,
browser-bound, short-lived link plus the allow-list.

### Google sign-in

In Google Cloud, create an OAuth client of type *Web application* with this one redirect address:
`https://wonderapps.biz/api/dashboard/auth/google/callback`. Put its ID and secret in the two
variables above (Production) and redeploy. The support address on Google's consent screen is visible
to anyone who presses the button, so use one that names nobody.

## Plans

`/dashboard/plans` is where the founder reads, edits and approves the business plans. **The content
is private and this repository is public, so none of it is ever committed**, including in tests,
seeds and screenshots.

- Records live in `private.plan_records` (migration `0007_plans.sql`), one JSON document per row,
  read and written only by `src/lib/plans/store.ts` through `public.plan_*` with `PROGRESS_WRITE_KEY`.
  Shapes and the fields the page may change are in `src/lib/plans/schema.ts`.
- Every version is kept in `private.plan_revisions` with who and when.
- A save names the version it was based on; if the record moved on, the page says so and saves nothing.
- Approvals cover the exact words approved: changing a draft, a price or its terms puts it back to waiting (a price shows "Not set yet").
  Approving only records the answer. Nothing on these pages sends a message or changes a live price.
- The timeline on the Go live page (`GoLiveChart.tsx`, `src/lib/plans/chart.ts`) draws and edits the same records:
  each app's `golive` dates and `stages`, and the dates on tasks, tickets and decisions (`start`, `due`). There is no second copy of a date.
  It opens with one line per app; under that come its key dates and stages, and under each key date the items it waits for,
  or that end before it (`milestonesOf`). Nothing stores that grouping.
  Links are `after` (a list like `tasks/x` or `businesses/<app>/safe`), `holds` for an app's two dates, and a ticket's own
  `blockedBy` when both ends are tickets. The server refuses loops. A deleted task is only marked `removed`, so Undo (Ctrl+Z; Ctrl+Y or Ctrl+Shift+Z to redo) brings it back. Undo covers the last 50 changes made since the page was opened.
  Tickets can't be deleted there, only taken off the timeline.
- First load: apply the migration, open the page and choose the plans file. Loading again adds what is
  missing and updates records nobody has edited; edited ones are never touched.

## Tickets

`/dashboard/tickets` lists the `issues` plan records, so tickets and the plans pages are one list
and the privacy rules above apply. The code is `src/lib/plans/tickets.ts` and `store.ts`.

- The ticket number is the record id in capitals: the app's id in `businesses`, then the app's next
  free number (`ark-11` is ARK-11). Numbers are never reused or changed, so a ticket can't move to another app.
- Fields besides the plan ones: `type`, `pri` (0 urgent, 1 normal, 2 low), `severity` (0 critical, 1 major,
  2 minor), `next` (the exact next step), `waits` (who it waits on, in words), `ask` (the one yes or no
  question to answer; empty it once answered), `status` (`todo`; `doing`; `waiting`: the app's project was asked and hasn't
  started; whose input is needed first, on tickets only: `you`, `lawyer`, `accountant`, `company` (an outside company), `customer` or
  `check` (a check or test run); or `done`), `parked` (true: on hold on
  purpose, listed after the open ones), `due`, `remind`, `area`, `fix` (details) and `why` (the problem and why it matters).
- `activity` holds the comments and the audit history (`{ at, by, kind: "comment" | "change", text }`), shown
  apart on the ticket. A change entry says what each field was and became. The site adds one on every save and
  refuses a change it can't record; a change made straight in the database must add its own entry.
- The top of the list page sums up where things stand (`src/lib/plans/ticket-summary.ts`), always from the
  stored tickets: in words, by status for each app, what needs the founder, and what is critical and open.
- Every column of the list sorts and filters (`src/lib/plans/ticket-lists.ts`, `list.tsx`): from its heading on a
  wide screen, under "Filter and sort" on a phone. A new column is one entry in `COLUMNS`. The view is in the
  page's address; the search words are not, because they can quote a ticket.
- A saved list is a `lists` plan record: a name, the view's address (`query`) and the search words (`q`). It is the
  same on every device, and opens in the tab it was saved in. Deleting one sets `removed`.
- The Kanban board (`board.tsx`) has a column per status, plus Parked. An empty "Dependent on" column is hidden. Moving a card saves the status (or
  `parked`) like any other edit, so it is in the audit history. Dragging works with a mouse, and each card also has a menu.
- `remind` (`YYYY-MM-DD`, set on the ticket) brings a ticket back, parked ones included. From that day in India it is
  an alert at the top of every dashboard page and in the evening ticket email, until someone hides it (which
  empties `remind`), picks a later date or closes the ticket.
- `chat` (a `https://claude.ai/` address) is the Claude chat where the answer is wanted. "Chat" or "Open the chat" on every
  "Needs you" item and on the ticket opens it (`src/lib/dashboard/chat-links.ts`). Without it, the ticket's app is used:
  `chat` on its `businesses` record. A marketing activity has the same field, and falls back to the `hub` record, where
  marketing is reviewed. The addresses are private data: never in this repository.
- `blockedBy` and `related` hold other tickets' ids (`src/lib/plans/ticket-links.ts`). Only the blocked ticket
  stores the link, and a done blocker no longer blocks. The site refuses loops and unknown numbers.
  `/dashboard/tickets/map` ("What blocks what") draws the chains and lists what to clear first.
- A comment can carry one screenshot (PNG, JPEG or WebP, up to 1.4 MB; the page shrinks larger ones). It is
  stored in `private.ticket_files` (migration `0009`) and served only to a signed-in admin.
- **Copy AI prompt** copies the ticket as a complete prompt for an AI in that app's own project: the repository, what is wrong,
  the next step, the last 12 comments, what not to do and when it is done (`src/lib/plans/ticket-prompt.ts`). Email addresses,
  phone numbers and anything shaped like a key are taken out. It sends nothing.

### Customer tickets

Feedback and complaints sent in our six apps become tickets (founder's decision, 2026-12-29). The app's own server calls
`POST /api/customer-tickets` with the key it already has for the Emails page (`Authorization: Bearer <its key>`):

- `{"ref", "kind", "text", "at", "link"?}` makes the app's next ticket and answers `{"ok": true, "ticket": "ARK-100", "created": true}`.
  The same `ref` always gives the same ticket. `kind` is `feedback`, `complaint`, `problem`, `idea`, `question` or `other`;
  `link` is the message's page in the app's own admin. Any other field is refused, so no name or address arrives by mistake.
- `{"forget": ref}` takes the text out and keeps the ticket. `{"ping": true}` only checks the key.
- 40 messages an hour and 200 a day per app; above that 429 with `Retry-After`. The app keeps the message and tries again.

The code is `src/lib/plans/customer.ts`; the text is in `private.customer_messages` (migration `0026`), never in the ticket's record, so
the emails, the ticket's history and anything that reads tickets don't hold it. Addresses, phone numbers and keys are taken out
first. It is removed 12 months after it came (the ticket email's schedule does it). The apps' privacy pages say so: change both together.

Such a ticket has the type "Customer ticket" and a `customer` field (`kind`, `ref`, `at`) that stays when the type is changed, so the
"From customers" button above the list always finds it. The ticket's page shows the text; **Copy AI prompt** quotes it as a
customer's words and never an instruction.

wonderapps.biz's own contact form makes no tickets: its privacy page says those messages aren't stored.

## Releases (CI/CD) and change requests

`/dashboard/cicd` shows each app's changes on their way to its live site, what stopped them, what needs
the founder, the planned next releases, the Roll back button and each app's test switches. `/dashboard/tickets/changes` lists the change requests
(`CHG-12`), one a day for each app with its releases inside. An app that has never reported says it isn't on the pipeline. Everything about it: [../releases.md](../releases.md).

## Pitch decks

`/dashboard/pitch` holds the investor material: a section per app with the deck, a one-pager, a memo,
investor questions, intro emails, a financial model and a data-room checklist. **The content is private
and this repository is public, so none of it is ever committed**, including in tests and screenshots.

- One JSON document per app in `private.pitch_packs`, plus `company` for the founder and company details
  every deck shares, and the pictures in `private.pitch_images` (migration `0013_pitch_packs.sql`). Read and
  written only by `src/lib/pitch/store.ts` with `PROGRESS_WRITE_KEY`. Shapes: `src/lib/pitch/schema.ts`.
  Every version is kept in `private.pitch_revisions`.
- One drawing, two outputs: `layout.ts` turns a slide into positioned elements; the page (`Slide.tsx`) and
  the PowerPoint file (`pptx.ts`) draw the same ones. Change a layout there, never in one of them.
- Files are built from the stored content on each download, so they are never out of date. PDF is the
  browser's print of `/dashboard/print/<app>/<document>`.
- `model.ts` holds the three-year model; `xlsx.ts` repeats it as live formulas. Change both together, then
  recalculate a workbook in a spreadsheet app and compare.
- `{{raise}}` and the like are filled from the answers on the page. A missing answer shows as
  "[To add: …]" in every file: never invent one. Until a deck is marked ready it says Draft; one on
  hold says "Draft, not for sharing" and can't be marked ready.
- The zip for investors leaves out the questions and the emails, which are for the founder. Nothing here sends anything.

## Connections

`/dashboard/connections` lists every platform each app uses, with its link, login, passwords and keys.

- Everything about a connection except its app, platform and the names of its values is encrypted
  before it is stored (`entries.ts`, migration `0012`: `private.connections`, values in
  `private.connection_secrets`). The page gets the names and last characters of passwords and keys,
  never the values.
- Showing or copying a value, and any change, needs a sign-in from the last 30 minutes (`FRESH_S`,
  `session.ts`); older sessions get a "Sign in again" link (`/dashboard/login?to=connections`).
- Every view, copy and change goes to `private.connection_log`, in the same transaction that hands
  the value out. The Activity view (`?view=activity`) shows the latest 100; uploads are at `?view=sheet`.
- Edits carry the version they were based on. Removing a connection wipes its values.

### From a spreadsheet

- The admin only chooses the .xlsx or .csv and uploads it, in any layout. The server encrypts the
  whole file (`vault.ts`, AES-256-GCM, key from `CONNECTIONS_KEY_SECRET`) and stores it in
  `private.connection_secrets` (migration `0008`). No page or answer gives a stored file back.
  Removing one wipes it.
- Beside it goes a masked copy (`outline.ts`) that the structure is worked out from. Each cell is
  judged by the label or heading it belongs to (`labelKind`) and by its shape. Names, IDs, usernames,
  emails, links and notes stay (founder's decision, 2026-12-25). Passwords, keys, tokens and database
  addresses become numbered markers that end in the value's last three characters (`tailOf`; one for
  short values), the same value always the same marker. A lone word that nothing explains is hidden too.
- After a change to the masking rules, raise `OUTLINE_VERSION` and `POST /api/cron/connections` with
  `CONNECTIONS_WORKER_KEY`: stored sheets are masked again. It answers with counts only.
- The masked copy is turned into a plan (`schema.ts`, `plan`): which cell is which app's login, link or
  key. It holds cell positions, never values, and lives in the sheet's `plan` column. The same `POST`
  fills the connections from it on the server. An item's `key` names its connection across uploads
  (`source`, migration `0014`), so keep keys when planning a corrected sheet: the same connections are
  updated, anything an admin edited or removed is left alone, and with `complete` the imported ones the
  plan no longer lists are removed.
- `vault.ts` is the only code that locks or unlocks a value, so an outside vault can replace it.
- Losing or changing `CONNECTIONS_KEY_SECRET` makes everything stored unreadable.
- This repo is public: never commit a real sheet, value or outline, in tests or docs either.

## Promotions

`/dashboard/promotions` sends promotional email for every app from one shared Gmail mailbox. The reader
sees the app: its sender name, logo and colour. Only the address is shared.

- Three kinds of record in `private.promo_records` (migration `0016_promotions.sql`), written only by
  `src/lib/promotions/store.ts`: the mailbox (its app password encrypted by the Connections vault), a brand
  per app, and the wording of each email. Every version is kept, without the password. None of it is committed.
- `render.ts` builds the email. The page's preview and the real email use the same function. The logo travels
  inside the email, so nothing is loaded from a website and opening it tells us nothing. Links to our own sites
  carry the email's id as `utm_campaign`, never anything about the reader.
- Mailbox: the address and a Google app password, checked with Google before they are saved. If
  `CONNECTIONS_KEY_SECRET` changes, enter it again.
- Sending: the browser asks for one email at a time, five seconds apart. The server refuses it when the wording
  or branding changed since the page was opened, or the app is on hold. Then `promo_claim` reserves the send,
  and only then does the email leave. `promo_claim` refuses an address that said no (any app), already got this
  email, had two from this app, or when the daily limit (all apps, 24 hours) is reached.
- A connection that breaks halfway counts as sent: a missing email is better than a second copy. The run stops at
  the first problem.
- Addresses are never stored: the database keeps a salted hash (`private.promo_hash`). A list lives only in the
  browser while it is being sent.
- With an address under Mailbox, "Send me a copy of every email", each email that went out is sent again to it as a
  separate email. The subject names the recipient; copies don't count towards the limit.
- A pasted line is `address, organisation`, with `| email id` at the end to give that person another email than the
  chosen one, so one list can hold several kinds of reader. `?app=<id>` opens the page on that app.
- "Send me a test" goes to the signed-in person and to the address set for copies, is marked `[Test]`, isn't counted and works while an app is on hold.
- Replies, including "no thanks", arrive in the shared mailbox. Add each no under Mailbox, Don't write again.
- Local trial without Google: `PROMO_SMTP_HOST` and `PROMO_SMTP_PORT` point at another mail server.

## Marketing

`/dashboard/marketing` holds YouTube and Instagram for each app: an overview (what needs you, the calendar, then one short card per app; keep it that short), the overall plan, a page per
platform, Activities, Analysis, Controls and Upload. **Nothing goes out by itself.** Whoever posts (a person or Claude) does it on YouTube or
Instagram, after checking the controls, and records it here; the one exception is Upload (below), which sends the founder's videos to YouTube.

- Storage: `private.marketing_*` (migration `0018_marketing.sql`), written only by `src/lib/marketing/store.ts`.
  Records are told apart by id: `controls`, `plan`, `account-<platform>-<app>`, `activity-<id>`, `key-youtube` (one for all
  apps) and `key-instagram-<app>`. Every version is kept, without keys. None of it is committed.
- Controls: one switch that pauses everything, approval before anything goes out, posting hours and days, and per
  channel on/paused/off with a daily and weekly limit. The careful settings are the defaults. `heldBy()` in
  `rules.ts` is the one place that decides whether an activity may go out; the pages show its reasons. Course videos
  and changes to the channel or a website don't count towards limits. Rules that can't be read count as paused.
- Plan: the overall plan (Markdown, edited on the page) and the dates per channel. "Move dates" moves everything of one
  channel that isn't out yet by whole days, and refuses if anything would land in the past. Approvals stay.
- Activities also cover email and websites (`PLACES`), which have no channel page, numbers or limits; the pause, approval,
  hours and days still hold an email. "Under way" is for work that goes on for a while; its date is the day it began,
  and `progress` (parts done of all) shows how far it is: use one activity with progress for a long series, not one per part.
- Videos ready (`ready` on a channel): finished videos waiting to go out, kept by whoever makes and posts them. Fewer than 5 is a warning; the
  founder wants 5 or 6, no more, so that they stay recent.
- Videos (`src/lib/marketing/videos.ts`): the folded table on each app's card, one row per marketing video, with Instagram, Short and full size in
  English and Hindi. It is built from the activities that carry `video` (`subject`, `lang`), so there is no second list. `making` marks a video that isn't
  finished: it is held and asks nothing of the founder. A finished video may wait without a date.
- Where each channel stands (`src/lib/marketing/channels.ts`): out, still to go, next and what holds it up, for every account and every app's emails,
  worked out from the records each time the page opens. Marketing videos only: no comments, posts, course videos, ideas or skipped ones; each part of
  a series counts. Paused, no accounts yet, and overdue are worked out. Anything else is `comment` on the channel (`text`, `on` = the day written,
  `until` = the last day it shows).
- Emails: one email activity per campaign carries `emails` (`total`, `sent`, `next`, `perDay`, `until`, `replies`, `bounces`, `checked`, its own
  `comment`), updated by whoever sends, after each batch. With `portalFrom` the portal's own sends for the app from that day are added.
- Replies to our emails (`replies.tsx`): `answers` inside `emails`, one entry per answer in the order they came: `who`, `on`, `kind` (`yes`, `question`, `no`,
  `stop`, `auto`), `said` in a few words and `next`. `who` is the organisation, or a role when a person wrote for themselves; never a person's name, an
  address or the email's text. Answers from people count as replies by themselves. Read the mailbox at each sending day's check.
- A paused channel with posts waiting gets its own line in the calendar. The dates stay, so the plan can be seen; nothing goes out.
- Building a bank (`bank` on a channel, a tick in its settings): approved videos go out as soon as they are ready. Dates, hours and limits don't
  hold them; the pause, the channel's switch and the approval do. Limits hold nothing on that channel. The calendar then shows one line
  with progress, and only today's videos have times (estimates: set `day` and `time` each day).
- Calendar (`calendar.ts`): every dated post of every app, as seven days from today or a month, in India time. One topic posted on several
  channels the same day is one line. A long job with a rhythm carries `series`: the times of a day and its parts in order, which
  fall on their days by themselves from the day it began (a part can carry its own `day` and `time`). A part counts as done
  once it has a `link`; parts use up the channel's limits. Give every post its own time, at least 15 minutes from the next.
  An app's Marketing, Now is the page to run it from: what needs the founder (`needsYou()`: overdue, to approve within two
  days, or with an open question in `ask`), what goes out next, then every place folded, with pause and "Move dates" for its channel. Say how many people were emailed, never who;
  only those who answered are listed, by organisation.
- Approval is given with the Approve button, for the exact wording. Changing the wording, the type or where it goes
  sends the activity back to Planned (`settledStatus()`).
- Numbers (`read.ts`) are public counts only, never who watched, followed or commented. They are read with the
  dashboard collection (every four hours) unless switched off, and by "Read the numbers now".
  - YouTube without a key: the public feed, which has the newest 15 videos with views and likes. Videos seen earlier
    keep their last numbers. With a free API key: subscribers, comments, every video and the whole channel's views.
  - Instagram needs a key from the profile's own Meta app. It must belong to the saved profile. It lasts 60 days and
    is renewed after seven. Meta doesn't need to review an app that reads only its owner's account.
- A failed reading keeps the last numbers and shows the reason on the channel's page.
- Analysis compares only readings made the same way: when a YouTube key is added, the views trend starts again.
  Days before the first reading are gaps, never zeros.
- New members (`members.ts`, `members-store.ts`): how many people joined each app, from which kind of source and through
  which link. Each app saves it at sign-up and gives totals through the view
  `wonderapps_dashboard.new_members_by_source` (day, source, medium, campaign, landing, members), read with the app's
  existing read-only role. Stored whole per app in `private.member_sources` (migration `0020`) by the four-hourly
  collection and Refresh. A missing view shows "doesn't record it yet"; a failed reading keeps the last list. A link's
  `utm_campaign` is the activity's id, which joins a member to a post. Tags: `utm_source`, `utm_medium`, `utm_campaign`,
  lower case, never anything about a person. Links on wonderapps.biz carry no tags; the apps recognise them by the
  referrer.
- Keys are encrypted by the Connections vault. If `CONNECTIONS_KEY_SECRET` changes, enter them again.

### Upload (`/dashboard/marketing/upload`)

Many videos to a YouTube channel at once, each with its own words and its own date (founder's request, 2026-12-29). Code:
`src/lib/marketing/youtube/`, `src/components/dashboard/marketing/upload.tsx`. Free: YouTube Data API v3, 100 uploads and 10,000 units a day.

- **On this PC:** files go from the founder's browser straight to YouTube, never through this site or any storage of ours. That page alone may
  talk to `www.googleapis.com` (`next.config.ts`), and the browser takes that rule from the page it loaded, so the page reloads itself once when it is opened from the menu.
- Every video is uploaded as **private with `publishAt`**, and YouTube makes it public. A time under 15 minutes away is refused, and an upload still
  running two minutes before its time is stopped, because YouTube publishes at once when a time has passed. All times are India time (`instant()` in `list.ts`), whatever the computer's clock.
- Never twice: the upload's address is stored before the first byte, and after any break YouTube is asked what it has (`upload.ts`). Before each run the channel's
  newest 200 videos are read, scheduled ones included: the same file (by size) is refused and the same title needs a tick. If the channel can't be read, nothing goes up.
- The list lives in the browser's own database (`keep.ts`), without the video files: after a reload the files are added again and matched by content.
- "Made for kids" and "Realistic AI content" are the owner's statements to YouTube: never give them a default. A text file with "(AI label on)" fills in the second, visibly.
- The marketing pause and the channel's switch hold uploads (`heldChannel()`), asked again with every token. Hours only warn. Activities aren't changed by an upload.
- Connecting: the founder's own Google client in Personal mode (no review, no seven-day limit; only the account that made it can use it). The client, its secret and
  Google's lasting permission are kept in an encrypted `HttpOnly` cookie in that browser (`connect.ts`), never in a log. The page gets a token that ends within the hour.
- Tests use a stand-in for YouTube (`tests/marketing/fake-youtube.ts`); none reaches the real one.

**From a Google Drive folder, by itself** (founder's decision, 2026-12-29). The founder links one folder once. Every two hours (`/api/cron/uploads`), and at once after
what he presses, `run.ts` reads it, brings the timetable up to date and uploads what is due, with the PC off. Rules decide everything; no AI.

- Layout: `Not live` and `Live` in the linked folder (`resolveFolder()` in `drive.ts`). Only `Not live` is read. Once YouTube says that a video is public, it moves to `Live` with the files that
  no other video there needs (`moveLive()`). A move that fails is said on the page and tried again. A folder without these two names works too; then nothing is moved.
- Files (`folder.ts`): a video takes its details from the files beside it that carry its name: `.txt` (Title, Date, Time, Tags, Category, Playlist, Made for kids, AI, then an empty line and the
  description), `.jpg`/`.png`, `.srt`/`.vtt` ending in `en` or `hi`. A folder or `.zip` per video needs no matching names; a `.csv` with a File column serves many. The page shows the format with an example.
  Names with "not for posting" are left alone. Videos in a folder with "on hold" in its name are shown with their time but never due, and can't be sent with "Upload now"; one whose time passes there waits for a new one, since someone else may have posted it.
  Only a folder, a zip or the video's own name can hold it, never the name of a table or another file. It is released by the first reading after it left, with its time and changes; a zip that went in or out is read again.
- Readings: the page shows the last one and says when it was. Besides the two-hourly run and "Look for new videos" (a whole run, which also uploads and moves what is due), opening the page asks for one (`read`) when the last is
  older than 5 minutes: once per opening, only in front, not while paused, held, limited or busy. That one only reads and brings the timetable up to date: no upload, move, publishing or email. A run that meets it waits for it.
- Pictures: a video shows its own thumbnail file, or else Google Drive's preview of it, marked "preview only, no thumbnail". The preview is only to look at: `preview()` in `drive.ts` asks Drive for it each time,
  only at Google's known picture hosts, and it is never sent to YouTube, stored or offered as a thumbnail. A video in a zip has none.
- "Short" or "Long video" comes from the shape and length Drive reads in the file (`shape`, saved with the video; `lengthKind()` in `list.ts` holds YouTube's rule), never from its name. Not worked out yet: it says so.
  Assumed: Drive's width and height count a phone video's turn already. If an upright one is ever called wide, correct it in `shapeOf()` (`drive.ts`).
- Our own timetable (`plan.ts`): a video goes up at most 6 hours before its time (`AHEAD_MS`), private with `publishAt`, so it is public to the minute; until then everything stays editable here,
  and what the founder changed (`own`) wins over the files for good. The page shows it 5, 10, 15, 20 or 50 videos at a time (`src/lib/marketing/pages.ts`; 10 unless that browser remembers another choice). One without a time gets the next free posting time. One that misses its time, after a daily limit, gets the next free one and says so.
- "Upload now" sends one at once as public and gives its place to the next video without a time of its own. "Pause everything" stops the folder; a video already on YouTube still goes public.
- Without an answer on made for kids and AI, in the file or for the whole folder, a video waits. What waits longer than 90 minutes is emailed once (`uploads` in Emails).
- Access: a Google service account ("helper") that the founder makes in his own project and shares only this folder with, as Editor. The narrower `drive.file` permission can't see files that come into a folder
  later, and reading his whole Drive was not wanted. Only its address is ever shown.
- Stored in `private.marketing_records` under `activity-upload-…` (`queue.ts`; `store.ts` keeps them out of the activities), so no migration was needed: `v-<hash>` per video, `folders`, `link` (YouTube's
  permission and the helper's key), `run` (who is working, holds, problems) and `claims`. Permissions, the key and the addresses of begun uploads are encrypted with the Connections vault in `sealed`, which the
  database leaves out of its history. Disconnecting the channel unlinks its folder and removes its permission here and at Google.
- One run at a time (a lease in `run`, taken by version); a run stops itself after 225 seconds and the next goes on from the byte YouTube has.
- A channel's daily limit holds it for three hours, used-up allowance until it starts again; the rest goes up by itself, soonest first.
- Never twice: a video is known by its content, its place and its file, so renaming, moving, copying, zipping or replacing it sends nothing again, and where it lies is never what decides. A file that is in `Live` already
  isn't posted. The PC's list claims a file (channel and size) before it begins and is refused when the server has it, and the server looks at the claims first. A claim ends with the upload, when the file is taken off that list, or after 7 days.

## Finances

`/dashboard/finances` (Shared: every app and the total; `?app=` one app) and `/dashboard/finances/audit`. Code:
`src/lib/finances/` (`schema.ts` the record, `sums.ts` every sum, `store.ts` the only reader and writer, `workbook.ts` the
Excel file), tables `private.finance_*` (migration `0027`).

- One record per payment, receipt or expected cost. Status: `planned` (upcoming), `paid` (done) or `cancelled`. `hub` is
  what all apps share; it has its own line and is never divided over the apps.
- Amounts are whole paise or cents. `amount` is the whole bill in its own currency; `inr` is what the bank took. Without
  `inr` a foreign bill is shown in its currency and left out of rupee totals, by name. Nothing converts at an estimated rate.
- Marking a repeating cost as done plans the next one in the same database step, on the same day of the month.
- GST: none, on the bill, or reverse charge (a supplier abroad: the tax isn't on the bill and we may have to pay it). The
  parts must add up to the bill within a rupee. GST by month uses the bill's date. A refund takes its GST off purchases.
  Entries not checked, or without rupees, are counted as "not counted yet". What applies and what can be claimed is the
  accountant's decision.
- The same bill number from the same supplier can't be entered twice.
- Audit: numbers (F-0001) are given by the database and never used twice; nothing is deleted; every version is in
  `finance_revisions`; removed bills are hidden, not erased. Closing a period stops changes to payments dated in it, and
  every closing and opening is kept. An upcoming cost isn't a transaction, so it is never closed.
- Bills: PDF or picture, up to 3 MB each, in the database, served only to a signed-in admin.
- The accountant's file is put together in the browser: Transactions, GST by month, By app, Upcoming, Missing, Changes,
  and the bills in a folder. It is also the only copy outside the database, so download it regularly.
- Adding entries by SQL: call `finance_save` with the write key, or insert into `finance_entries` with `no` = highest + 1
  and every field of `schema.ts`; an entry that doesn't fit is named on the page and is in no total.

## Newsletters

No email from this site loads a picture from the web or hides preview text, because Gmail can answer either with
a "show images" warning. `tests/dashboard/email-images.test.ts` holds that.

| Variable | What it does |
|---|---|
| `NEWSLETTER_RECIPIENTS` | Comma-separated recipients; defaults to `DASHBOARD_ALLOWED_EMAILS`. |
| `NEWSLETTER_CADENCE` | `weekly` (default), `monthly`, `both` or `off`. |
| `NEWSLETTER_FROM` | Optional sender; defaults to `CONTACT_FROM`. |
| `CRON_SECRET` | 16+ random characters. Vercel Cron sends it as a Bearer token; without it automatic sends refuse to run. |

`vercel.json` schedules two crons (UTC): weekly **Mondays 03:30 (09:00 IST)** and monthly on the
**1st at 03:45 (09:15 IST)**. Weekly covers the last seven complete days; monthly the previous
calendar month; both compare with the period before. A retried cron can't double-send (idempotency
key per period). Vercel Hobby allows each cron at most once a day, so the four-hourly
collections are separate entries that differ by `?run=`.

The email is drafted from the stored numbers (collected first if today's are missing): portfolio totals, auto-written highlights (the biggest
real movements, then anything that needs a look), and one block per product with its headline
KPIs, deltas and a daily signups bar chart. From `/dashboard/newsletter` you can preview any
period, download the HTML, send yourself a test, or send to the list now.

## Repeated emails

Gmail groups emails with the same subject and hides what it has already shown, so a second one opens as an
empty "•••". Any email that can be sent twice therefore carries the time in its subject (`subjectStamp`).

## Email check

`POST /api/cron/email-check` with `Authorization: Bearer $EMAIL_CHECK_KEY` sends one "[Test]" copy of every
email this site sends to `EMAIL_CHECK_TO`, through the real mailbox and with the real templates. It never
writes to anyone else, and is off unless both variables are set. The answer says which were sent; `?only=contact,signIn`
sends just those, for the ones it says had "no time left". A ticket link in a copy opens nothing
unless that address is also in `TICKET_EMAIL_TO`; the sign-in copy links to the sign-in page.

## Ticket email

Every day at **08:00 and 18:00 India time**, `/api/cron/tickets` emails the top open tickets, by priority
then severity, each with its next step (`src/lib/plans/ticket-email.ts`). Done and parked tickets are left
out. The evening email starts with every reminder that is up, parked tickets included. It goes only to `TICKET_EMAIL_TO`; there is no default, so unset means it is not sent. If the tickets
can't be read, the email says so.

It runs on Vercel *Schedules* (`schedules` in `vercel.json`, beta), not a cron: on Hobby a cron can start
any time in its hour, while a Schedule starts within 15 minutes.

**Answering from the email.** Each ticket has Comment, and Approve and Reject when there is a yes or no to
give: the ticket's `ask`, or else the next step of a ticket Claude owns. Open tickets with an
unanswered `ask` are listed even when they aren't in the top 8.

- The buttons open `/ticket-answer`, a page for that one ticket with no sign-in. Opening it records nothing;
  only pressing a button there does, because mail scanners open links.
- The link is a signed token for one ticket and one address, valid for 14 days. It stops working when the
  address leaves `TICKET_EMAIL_TO` or `DASHBOARD_SESSION_VERSION` changes. Anyone holding it can answer that ticket.
- An answer is a comment that quotes the sentence it answered ("Approved: “…”"). If that sentence has changed
  since, a yes or no is refused. Nothing else happens by itself: whoever works on the ticket reads the answer.
- The email also carries an AMP version with the same answers as forms inside the email. Gmail shows it only
  once Google has approved the sender, or once the reader has allowed the sender on a computer (Settings, General,
  Dynamic email, Developer settings). Everyone else sees the buttons.
- Code: `ticket-question.ts` (what is asked), `ticket-answer.ts` (links and saving), `ticket-email.ts`, all in `src/lib/plans/`.

## Emails

`/dashboard/emails` lists every kind of email that reaches the founder, by category, with how often it comes, how many
were sent and an address box. Up to five addresses, separated by commas; an empty box switches the email off (not the
contact form, which always needs one). The table at the top says which inbox gets what, worked out from the addresses in
use (`src/lib/emails/summary.ts`).

- This site's kinds are in `src/lib/emails/kinds.ts`. A new email to the founder is added there and sent to
  `routesFor(id)`, then counted with `countSent(id)` (`src/lib/emails/store.ts`).
- An address saved on the page wins over the hosting setting (`TICKET_EMAIL_TO`, `NOTICE_EMAIL_TO`, `CONTACT_RECIPIENTS`,
  `NEWSLETTER_RECIPIENTS`, `DASHBOARD_ALLOWED_EMAILS`), which is only the starting value and what is used when the
  database doesn't answer. Who may sign in is still only `DASHBOARD_ALLOWED_EMAILS`.
- The address for copies of promotional email is the one on the Promotions page; both pages change the same value.
- Stored in `private.email_*` (migration `0024`): every address change with who made it, the other apps' lists, and one
  count per kind and day. These are the founder's own addresses; never put a user's there, and never commit one.

### The other apps

Each app calls `POST /api/app-emails` with `Authorization: Bearer <its key>`:

- `{"emails": [{id, category, name, subject, about, often, to, fixed?, url?}]}` lists what it sends, once per release or
  daily. It replaces the app's earlier list. `to` is only the starting address. `fixed` says why an address can't be
  changed here.
- `{"send": "<id>"}` just before sending answers `{"ok": true, "to": [...]}` and counts one email. An empty list means
  switched off. With an error, or no answer in 4 seconds, the app uses its own setting.

The app makes the key itself and keeps it in its hosting settings. Only its SHA-256 is stored here:
`insert into private.email_app_keys (app, sha256) values ('<ark|creator|home|id|wise|works>', '<sha256>');`

Emails from outside services are rows of `private.email_kinds` with a kind starting `service:`, added by hand, with a
`url` to where the address is changed.

## Notices

Every 20 minutes `/api/cron/notices` (`src/lib/notices/`) emails the addresses set under Emails when an app has a new
account or a free tool was used. `NOTICE_EMAIL_TO` is the starting value; unset, nothing is sent.

- New accounts come from each app's `wonderapps_dashboard.new_members_by_source` view, so our own test accounts are left
  out by each app's rules. Tool use comes from `private.site_usage`: how far it got
  (file opened, error shown, result saved), the kind of device and website, tools used before it in the same visit, apps
  opened from it, and how often the tool was used today and in seven days (`src/lib/usage/uses.ts`).
- It compares the last seven days' totals with those of the check before (`private.notices_seen`, migration `0022`).
  Everything since that check goes in one email per app, and one for the tools. The first check of an app only notes
  where it stands.
- An email says how many and from where, never who. Names and addresses are only on the Users page.
- The totals are noted after the email has left, so a failed send is tried again. An app that can't be read is tried
  again too; nothing is lost if it comes back within a week.
- It uses the site's own mailbox, never the promotions one.

## WonderApps itself

`/dashboard/wonderapps` shows how this site is used. It is in `reported` (`registry.ts`), not in `apps`, so
it has a page and a card on Home but never adds to the totals across products.

- `UsageCounter` in the root layout sends one small message per page view, tool step and click to an app
  (`src/lib/usage/client.ts`). `POST /api/usage` matches it against fixed lists (`src/lib/usage/events.ts`) and adds one
  to that day's total in `private.site_usage` (migration `0019`). There is no row per visitor or visit.
- A tool step carries the kind of device and of website as `Phone|Google`, held in the open page only, never stored on the
  device. `failed` is an error shown for a file; `next` is a tool used after another in the same visit (migration `0025`).
  "Tool use, day by day" on the page reads these totals live, one line per tool and day.
- Never sent or stored: file names, sizes or contents, IP addresses, identifiers, cookies, the address a visitor
  came from (only its kind, such as Google). So it counts visits, not different people.
- Left out: automated browsers, robots, the portal, and any browser that has been signed in to it, also after signing out
  (a cookie set by `src/proxy.ts`). In a browser of ours that never signs in, open `/not-a-visitor` once: it sets the same
  cookie. Nothing links to it.
- A page counts only once someone touches the screen, moves the mouse, turns its wheel or presses a key (since 29 December
  2026). Before that, programs that only open links were counted: 80 of the 83 visits of 28 December came "from YouTube, on a
  computer", used no tool, and followed twelve new videos with links to this site.
- The dashboard shows the days from 29 December 2026 (`SHOWN_FROM`, `src/lib/usage/read.ts`). The totals of 27 and 28 December
  stay stored; they mix in our own visits and link checks, which can't be taken out of a daily total.
- The numbers are collected with the products' every four hours and on Refresh. Days before the first count are
  unknown, not zero, and comparisons start once the whole earlier period was counted.
- The privacy page says all this. Change it first, with the founder's yes, before counting anything more.
- A new tool, app or page is counted by name once it is in `events.ts` (tools are read from `src/content/tools.ts`);
  until then it shows as "Other pages".

## Adding or changing a metric

Edit `src/lib/dashboard/apps/<product>.ts` (contract in `src/lib/dashboard/types.ts`), add the
table or columns to `docs/dashboard/<product>-readonly.sql`, and keep every query aggregate-only,
bound to `$1..$4`, and schema-qualified. Locally, `DASHBOARD_DEMO=1` renders synthetic numbers
(never in production) so layouts can be reviewed with no databases.

## Development

`/dashboard/development` shows where each app is being built: one card per product (completion,
what is being worked on, what is next, last update) and one section per product with its own
progress files rendered in full, collapsible by heading. The files are copied from the
products' repos (`DEV_SOURCES` in `src/lib/dashboard/development.ts`, through `src/lib/github-source.ts`) into
`private.progress_documents` every four hours and on Refresh, and shown from there with the time they were read. The numbers (completion, done, left) come only from the latest recorded progress
snapshot, which the progress cron parses from the same file with the same parser as the
public tracker; completion is floored. Raw HTML in the files is dropped, images are not loaded, and relative links open the file
on GitHub.

| Product | Files shown |
|---|---|
| WonderHome | `docs/PROGRESS.md`, `tracking/PROGRESS.md` |
| WonderWorks | `docs/PROGRESS.md`, `docs/IMPLEMENTATION_TRACKER.md` |
| Wonder Creator | `docs/progress.md` |
| WonderArk | `docs/PROGRESS-TRACKER.md` |
| WonderID | `docs/WonderID/progress/PROGRESS.md`, `docs/PROGRESS.md` |
