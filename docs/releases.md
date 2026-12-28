# Releases: from a pull request to the live site

A change goes live by itself as soon as it is built and nothing needs a person. Its app's switches say
which tests run, and whether they can stop it. Every go-live is in a change request (`CHG-12`) in the portal with its tickets, version number, test results and
history. `/dashboard/cicd` shows each app's stages; `/dashboard/tickets/changes` lists the change
requests. Both are private.

| Stage | Id | What happens | Where |
|---|---|---|---|
| Checks | `checks` | Unit tests, types, lint, dependency audit and secret scan, first on Claude's machine (`npm run check`), then on the pull request | `ci.yml` |
| Test site | `test` | Only when tests can stop a release: unit tests on a fresh build, and the browser suite. An app with a test site uses it; this site has none, so it uses a temporary copy with its own database | `release.yml` |
| Final check | `candidate` | Only when tests can stop a release: the read-only checks in `smoke/` against the exact version that will go live, while Vercel still keeps it off `wonderapps.biz` | `release.yml` |
| Go live | `golive` | The commit status "Release gate" turns green and Vercel switches the live address. The version gets the next number (`v12`) and is recorded as live at once. The tickets it fixes are closed, or when tests run beside it, once they pass | `release.yml` |
| Live check | `live` | Beside the version, never holding anything: the same read-only checks against `wonderapps.biz` | `release-tests.yml` |

A failure before "Go live" stops the change, and the live site is untouched. A failure beside a live version
undoes nothing: the founder gets an email and an alert with the Roll back button.

## The switches per app

`/dashboard/cicd` → the app → Tests. Each change is kept with who and when (`private.release_settings`,
migration `0017`) and applies from the next release. A change request keeps the switches it started with.

| Switch | Default | Off | On |
|---|---|---|---|
| Run automatic tests | off | No unit, test-site or browser test runs for a release, and nothing is installed for them | They run |
| Tests can stop a release | off | The version goes live at once; the tests run beside it in `release-tests.yml` and alert when they fail | They run first, in `release.yml`, and a failure stops the release |
| Check the live site | on | Nothing looks at the live site after a release | The live check runs beside the version |

- Whatever the switches say, a build that fails stays off the site, and a database change that can lose stored
  data waits for the founder. A pull request's own checks still run before its merge.
- Everything beside a release is in a workflow of its own, with a queue per version, so the next release never waits for it.
- An app that holds only on a short set sets `BROWSER_TESTS_SHORT_SET: "true"` on the step that runs
  `release.mjs open`; its full suite then still runs beside every release.
- `release.mjs open` asks for the switches and writes `TESTS_HOLD`. If the database can't answer, the last
  release's answer is used. If the portal can't be reached at all, nothing is released.

## Change requests: one a day for each app

- A change request holds all of an app's releases of one day (the founder's calendar), each with its version,
  tickets, tests and history. Its number is that of the day's first release. A rollback is a line in it.
- A release that waits for an answer has a change request of its own, so the question stands alone.
- An open pull request has none. It shows as "Coming next" and joins the day's once it is merged.
- A version replaced on its way by a newer one is folded away in the change request of the newer one.
- In `private.releases` a row is still one release, and rollback and the pipeline work per release. `group` in its
  data is the change request (`groupFor()` in `model.ts`, set when the release starts), so the apps' pipelines
  know nothing of it: the number they print may be that of the release. `/dashboard/tickets/changes/<n>` finds both.

## Merging

- A pull request merges by itself as soon as its checks are green (the `merge` job in `ci.yml`), and its
  release starts at once. **To hold one, make it a draft**; marking it ready runs the checks and merges it.
  Only the owner's pull requests from this repository's own branches do: never a fork, another author or a bot.
  A check that failed, was skipped or is missing means no merge.
  Anything the founder must see first (public numbers, legal text) is opened as a draft.
- It isn't merged by itself, and must be merged by hand, when it changes the database (its migration may have to
  run first), when it conflicts with main, or when the last nightly run failed (once the fix is on `main`, run the whole nightly by hand there: a full green run lets merges go on). Its "Merge" job says why.
- A pull request uses three machines: `checks`, `Stored data` and `Merge`, which waits for the other two. The
  account has twenty for all its repositories together, and waiting for one was the slowest step.
- GitHub sometimes hangs. A download that hangs is given up after a minute and tried once more. Checks that still
  run into their time limit are run once more as a whole: at once, or by the hourly look (`release-approved.yml`) when
  the "Merge" job hung too. If they hang again, the founder gets an email. Pull requests over a day old are left alone.
- No turns: each thread merges when it is ready. Releases queue by themselves, and if several wait the newest
  carries the others. Only a conflict with main is a reason to wait.
- No repository setting is needed. GitHub's own auto-merge would need "Allow auto-merge" and a protected main.

## Where the time goes

Measured on 2026-12-26, before: checks 51 to 111 seconds, waiting for someone to merge 11 to 108, merge to live 46 to 89.
`release.yml` now starts at the merge, beside Vercel's build, so the gate is open before the build is
done and only the build itself is waited for. Vercel doesn't put a failed build live, whatever the gate says.
The gate is opened again if Vercel missed it. When tests can stop a release, it starts once the version is
built, as before, because the tests need its address.

## What a pull request says

- `Fixes HUB-<n>` closes that ticket once the change is live. `Refs HUB-<n>` only comments on it: use
  that when a person or a later test run still has to confirm it.
- `Founder check:` followed by steps, one per line, shows them on the change request as "Worth a look". It holds nothing.
- `Rollback warning:` followed by one or two sentences, for a change after which going back needs something done or known first
  (a setting outside the code, say). The Roll back panel shows it for every older version, and it must be ticked off first.
- Ticket numbers only, never ticket text: the repository and its logs are public.

## When a person is asked

Only when a rollback can't undo it (founder's decision, 2026-12-27; `asksFirst()` in `model.ts`): a database
change that can lose or break stored data (drop, truncate, delete, rename, change of type, `not null`, an `update`
of a column the same file didn't add, or an insert that overwrites rows already there) waits
(`held`). Everything else goes live by itself. Bringing back something that was rolled back is noted in the
history. A version that was on its way when the site was rolled back is kept off, because it would undo the
rollback: nobody is asked, and it goes out with the next release or when `release.yml` is started again for it. 

The check reads the SQL in the pull request. It looks into `DO` blocks, functions the same file creates and runs, and
SQL written as text inside them. **It can't see what a function already in the database does**, or SQL put together from
table contents. When a migration calls such a function and that could change stored rows, say so in the pull request
and treat it as one that can lose data: ask first.

One exception, the founder's (2026-12-28, for the email wording of The Ways of the Wise only): `scripts/wording.json` lists tables, or
`table.column`, that hold nothing but wording, for example `["email_templates"]`. New text there isn't asked about; removing
rows, changing the table, or touching anything else still is. The list counts as it stood before the change, so a
change can't excuse itself. An app without the file has no exceptions. **A new entry needs the founder's yes.**

It asks before the merge, because an app's migrations can reach the live database at the merge or even before it:
the check "Stored data" (`release.mjs data` in `ci.yml`) stays red until the founder has said yes in the portal.
**Never merge past it, and never run such a migration on a live database before it is green**, by hand either:
open the pull request first, and look at that check before running the SQL. A workflow
that applies migrations after a merge starts with `release.mjs may-migrate` and every file that still waits to run, so an earlier refused one isn't
carried in by a later merge (needs the full git history, `pull-requests: read` and
`checks: read`), which stops it unless that check was green. GitHub holds the merge itself only where main requires
the check, by name or through a job that needs it; here it doesn't. After a yes `release-approved.yml` runs the check again (or run it
again by hand), and the release asks nothing more. The answer covers those very files: edited since, it is asked
again. If one is merged anyway, its release still waits. For any of these the founder gets an email and an alert on every portal page, with the
steps, links, ticket numbers and the Approve and Reject buttons. What was approved once is not asked again.

With a hosting key (below) the portal puts an approved version live in seconds and checks the live site itself.
Without a key only the schedule of `release-approved.yml` lets it through, and GitHub can start scheduled runs
hours late, so add a key.

A failure is emailed too. It asks the founder for nothing unless something failed beside a live version; then
the Roll back button is there. Failed checks on an open pull request show on the CI/CD page only.

## Rolling back

CI/CD page (or the change request that is live) → Roll back → choose the version → confirm.

- The rollback is recorded in the day's change request. Vercel switches in seconds to the version before the
  current one. The free plan keeps only that one ready, so an older version is built again first, a few minutes.
- The portal then checks the live site itself: it opens, and shows the right version. Tickets fixed by what was undone are reopened.
- The rolled-back change is still on `main`. Fix or revert it; the next release that contains it
  waits for an answer, so the fault can't slip back.
- After a rollback the page has a second button, **Put v… back**: the same version is live again in seconds, without a
  new build, and tickets that were reopened close again. It is there until another release goes live.
- Only the code goes back, **not the database**. The page warns when a version being undone changed
  stored data in a way the older one may not understand.
- It needs a hosting key for the app, this site included: `/dashboard/cicd` → the app → Rollback key. It is stored
  encrypted, like Connections. `RELEASE_HOSTING_KEY` is only a fallback for this site, normally not set.
- An app's own project can hand its key over itself: `POST /api/releases/key` with `app`, `team` and `key`. The portal
  keeps it only if it opens the project behind that app's live address and no other project. The founder approved one
  such key per app on 2026-12-27. Replacing one: hand over the new key first, and delete the old one only after the portal
  has said yes to the new one.
- **What such a key can do.** Vercel has nothing narrower than one project, and such a key can read and change everything
  in it: versions, domains, settings and environment variables. Values saved as "Secret" (or "Sensitive") can't be read back
  by anyone, others can. So treat it like a password to that app: keep database keys and other secrets of that type, and
  give the key an end date a year ahead. It can't reach other projects or the account, or make new keys.
- **What the portal uses it for:** a rollback the founder asked for, putting a version live that the founder approved, and
  switching to a version that passed the pipeline when Vercel stopped doing so after a rollback. Nothing else reads it, and
  no answer or log contains it.

### Database changes that can be rolled back

Expand first, contract later. Release one adds the new column or table and writes both; a later
release, once nothing reads the old one, removes it. Apply the migration before the release that
needs it, so both the old and the new version work with the database at every moment.

## Signals that don't come

On 2026-12-26 a rollback worked in 4 seconds, but its live check never started: it waited for the hosting
service's "promoted" signal. The service has a separate "rollback" event, and doesn't send it to GitHub (its
list of `repository_dispatch` events has none). The rule since then: **nothing waits only for a signal from
somewhere else.** Each wait has a second way to go on, a time limit and an alert, and a test in
`tests/releases/` in which the signal never comes. Keep it so when you add one.

| What waits | Normally started by | Second way | If that fails too |
|---|---|---|---|
| A release after a merge | The merge itself → `release.yml` (the `merge` job starts it, or the push) | Vercel's "ready" signal → `release-start.yml` starts it if nothing has within 3 minutes; then the clock of `release-approved.yml` | The founder is told 25 minutes after the merge is known |
| A release whose tests come first | Vercel's "ready" signal → `release-start.yml` → `release.yml` | `release.yml` starts `release-start.yml` at the merge, which waits 12 minutes and then starts it | The founder is told 25 minutes after the merge |
| The switch to a new version | Vercel, once it is built and the gate is open | `release.mjs await-live` opens the gate again and asks the portal to switch, 15 seconds after the build and then every minute | The run fails 10 minutes after the build, or 25 minutes after it started, and the founder is told |
| A merge hosting builds nothing for (Keeping hosting use low, below) | Nothing: `release.mjs merged` runs the app's own `ignoreCommand` from `vercel.json` and tells the portal | It goes out with the next release | Any doubt counts as a build |
| An approved version | The portal, with the hosting key | `release-approved.yml`; the portal's clock tries again and looks at the live site | The founder is told once, 10 to 30 minutes after the approval |
| A rollback | The portal, with the hosting key | The portal's clock looks at the live site | Marked as stopped, and the founder is told, after 90 minutes |
| The live check | After a release `release.yml`; after a rollback or an approval the portal itself | The portal's clock does the check itself after 10 minutes | A failed check alerts |
| Tests beside a release | `release.yml`; after an approval the clock of `release-approved.yml` | The clock of `release-approved.yml` | Counted as failed after 10 to 30 minutes (6 hours after an approval, because GitHub's clock is late), with an alert |

`release-start.yml` finds the build in GitHub's deployments, or else in Vercel's status on the commit. A held
version has only the status ("Waiting for checks to complete") until its gate opens, and so does a project with
GitHub deployments switched off (`gitProviderOptions.createDeployments`). The status has no address of the build.
That is enough unless tests can stop a release: the final check opens that address, so it then fails and alerts.

A live check that finds another version because a newer one has just gone live isn't a failure: the portal
drops its result, and the newer version has its own check.

The clock is `/api/cron/releases` (Vercel Schedules, every 20 minutes, the free plan allows 15). The four-hourly
dashboard collection, each app's own `release-approved.yml` and opening the CI/CD page do the same work, so one
silent clock isn't enough to miss something. The page says "Waiting to start" until something really runs.

## Keeping hosting use low

The free hosting plan pauses every project of an account that uses up its month (founder's request, 2026-12-27, HUB-65).
A release may cost as little as this:

- **A merge that changes nothing on the site isn't built** and gets no release and no live check. The rule is
  `scripts/site-changed.mjs`, run by hosting as `ignoreCommand` and by `release.mjs`. It lists what never reaches
  the site (docs, tests, workflows, Markdown files in the root) and builds for everything else, for a migration and
  on any doubt. It compares with the version built last, not the commit before, so a site change whose build was
  dropped isn't lost. A build that no merge asked for (a deploy hook, a redeploy, a changed setting) is always made.
  The one gap: a hook called within 15 minutes after a merge that was skipped. An app that uses a hook puts its own
  check before this one.
  A skipped build still counts towards the daily number of deployments.
- If hosting skips a build whose release had already started ("Canceled by Ignored Build Step"), the release script tells
  the portal, and the change waits for the next release instead of standing there as an empty one.
- **`/api/version` is a file made with the build**, so asking for it runs nothing. `release.mjs` watches the build on
  GitHub and asks the live address only once it is done, every 10 seconds.
- **The live check opens each page once**, on a phone, without pictures, video, fonts or pages fetched ahead.
- **`release-approved.yml` looks once an hour.** The portal carries out approvals itself with the hosting key; this
  is only the second way, and for running an approved "Stored data" check again.

How much is used, and what else keeps it low: `docs/operations.md`, Usage.

## When something is stuck

- **A new version isn't going live.** The "Release gate" status on the commit says why. Pending:
  tests are running or it waits for an answer. Missing: `release.yml` didn't start, and
  `release-start.yml` will start it; or run it by hand with the commit (and the address Vercel gave the build, if tests come first).
- **A release went quiet.** After 90 minutes without a report it is marked as stopped and the founder is told.
- **The portal is down, so nothing can be released through it.** Vercel → the project → Deployments →
  the version → Promote. This skips the gate, so it leaves no change request: for emergencies only.
- **Several merges at once.** They are tested one at a time; if more wait, only the newest runs and it
  carries the others.

## How it is built

- `scripts/release.mjs` is the pipeline's side: no dependencies, usable by any of the apps. It reports
  to `POST /api/releases` with GitHub's signed identity token, so there is no shared secret.
  `src/lib/releases/oidc.ts` lists the repositories let in. A pull request can only report its own
  checks; everything else needs `main`.
- `src/lib/releases/service.ts` decides what happens; `model.ts` holds the rules, without input or
  output. Records: `private.releases`, keys: `private.release_keys` (migration `0015`), never publicly readable.
- Vercel holds a version back because of the project's deployment check "Release gate"
  (`requires: deployment-url`, `blocks: deployment-alias`, production only).

## Adding an app

1. Copy `scripts/release.mjs` and the five `release*.yml` workflows; set `LIVE_URL`, and make the
   `test` stage deploy to and test the app's own test site. Add the `stored-data` and `merge`
   jobs to its pull-request workflow, with the names of its own checks in `JOBS`, and `MERGE_METHOD: merge` if it uses merge commits. If `vercel.json` isn't in the root, set `VERCEL_CONFIG` (for example
   `apps/web/vercel.json`) in `release.yml` and `release-start.yml`. If several Vercel projects build the
   repository, set `VERCEL_STATUS` to the name of the live project's commit status in `release.yml`,
   `release-start.yml` and `release-approved.yml`.
2. Add `scripts/site-changed.mjs` as `ignoreCommand`, with any folder of yours that never reaches the site after it. Check that
   nothing in its list is read by a page. Add a static `/api/version` (`dynamic = "force-static"`), answering `{ "version": <first 12 characters of the commit> }` without a sign-in (another address
   goes in `VERSION_PATHS` in `src/lib/releases/hosting.ts` and in the workflows' `VERSION_PATH`), and read-only
   checks like `smoke/` that are safe on the live site.
3. If the test site or new versions are behind the hosting login, add a Trusted Sources rule to the app's
   Vercel project (`PATCH /v1/projects/<id>/trusted-sources`; it replaces the lists, so keep what is
   there) for GitHub's issuer, limited to that repository and `main`, for `production` (the final check) and the
   environment the test site runs in. The tests send GitHub's identity token as
   `x-vercel-trusted-oidc-idp-token`, to that address only. No key is stored and the login stays on for everyone else.
   - The rule: issuer `https://token.actions.githubusercontent.com`; claims `aud` = `https://github.com/<owner>`,
     `repository` = `<owner>/<repository>`, `ref` = `refs/heads/main`; to `production`. First used in CHG-13.
   - The job needs `id-token: write` and asks GitHub for a token with that audience. Fetch a new one every two
     minutes and mask it in the log. In Playwright add the header in `context.route()` for the checked
     origin, never in `extraHTTPHeaders`. A header added with `route.continue()` is repeated after a
     redirect, also to another site (seen in Ways of Wise). So ask with `route.fetch({ maxRedirects: 0 })`,
     and when a redirect leads off the checked site, pass it to the browser without the token.
   - Check in the same run that a request without the token still meets the login.
   - In a large repository add `sparse-checkout: scripts` to the checkout of `release.yml` too when its tests are off
     (one app went from 62 seconds to 1). The script needs only itself, the root files and the git history.
4. Check that `gitProviderOptions.disableRepositoryDispatchEvents` isn't true on that Vercel project, or
   as the team's default. If it is, GitHub never hears about a new version and nothing starts.
5. Every build of the repository sends the signal, a test site's too. `release-start.yml` runs only for production
   builds of `main`. If the repository feeds two Vercel projects, check the project there as well.
6. Merge that, then add the "Release gate" deployment check to the app's Vercel project.
7. For one-click rollback, hand over a hosting key limited to that project (Rolling back, above).
