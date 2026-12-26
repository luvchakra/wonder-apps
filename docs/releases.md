# Releases: from a pull request to the live site

Every change goes through five stages. It goes live by itself when they pass, and every go-live has
a change request (`CHG-12`) in the portal with its tickets, version number, test results and
history. `/dashboard/cicd` shows each app's stages; `/dashboard/tickets/changes` lists the change
requests. Both are private.

| Stage | Id | What happens | Where |
|---|---|---|---|
| Checks | `checks` | Unit tests, types, lint, dependency audit and secret scan, first on Claude's machine (`npm run check`), then on the pull request | `ci.yml` |
| Test site | `test` | Unit tests on a fresh build, and the full browser suite when it may stop a release (below). An app with a test site uses it; this site has none, so it uses a temporary copy with its own database | `release.yml` |
| Final check | `candidate` | Vercel has built the exact version that will go live but keeps it off `wonderapps.biz`. The read-only checks in `smoke/` run against it | `release.yml` |
| Go live | `golive` | The commit status "Release gate" turns green and Vercel switches the live address. The version gets the next number (`v12`) | `release.yml` |
| Live check | `live` | The same checks against `wonderapps.biz`. Then the tickets are closed | `release.yml` |

A failure at any stage stops the change. Before stage 4 the live site is untouched.

## Browser tests: a switch per app

`/dashboard/cicd` → the app → "Browser tests can stop a release". Off for every app until the founder
switches it on; every change of it is kept with who and when (`private.release_settings`, migration `0017`).

- **Off:** `release-browser-tests.yml` runs the suite once the version is live. The result is added to its
  change request. A failure changes nothing on the live site: the founder gets an email and an alert,
  with the Roll back button, until a newer version is live.
- **On:** they are part of the test stage, and a failure stops the release. An app that holds only on a
  short set sets `BROWSER_TESTS_SHORT_SET: "true"` on the step that runs `release.mjs open`; its full
  suite then still runs beside every release and alerts.
- Always, whatever the switch says: unit tests, the pull request's checks, the final check and the live check.
- `release.mjs open` asks for the switch and writes `BROWSER_TESTS`. The answer is kept on the change
  request, so switching it takes effect from the next release. If the database can't answer, the last
  release's answer is used. If the portal can't be reached at all, nothing is released.

## What a pull request says

- `Fixes HUB-<n>` closes that ticket once the change is live. `Refs HUB-<n>` only comments on it: use
  that when a person or a later test run still has to confirm it.
- `Founder check:` followed by steps, one per line, holds the change for an answer after its tests.
  Use it for public numbers, legal text, prices, and anything only a person can judge.
- Ticket numbers only, never ticket text: the repository and its logs are public.

## When a person is asked

It waits (`held`) when the pull request has a founder check, when a database change can lose or break
stored data (drop, truncate, delete, rename, change of type, `not null`), when it brings back
something that was rolled back, or when the site was rolled back while it was on its way. The founder gets an email and an alert on every portal page, with the
steps, links, ticket numbers and the Approve and Reject buttons. What was approved once is not asked again.

With a hosting key (below) an approval goes live in seconds, and the switch itself starts
`release-approved.yml`, which runs the live check. Without a key only that workflow's schedule lets it
through, and GitHub can start scheduled runs hours late, so add a key.

A failure is emailed too. It asks the founder for nothing unless the live check failed; then the first
step is the Roll back button. Failed checks on an open pull request show on the CI/CD page only.

## Rolling back

CI/CD page (or the change request that is live) → Roll back → choose the version → confirm.

- The rollback gets its own change request. Vercel switches in seconds to the version before the
  current one. The free plan keeps only that one ready, so an older version is built again first, a few minutes.
- The full live check then runs again. Tickets fixed by what was undone are reopened.
- The rolled-back change is still on `main`. Fix or revert it; the next release that contains it
  waits for an answer, so the fault can't slip back.
- Only the code goes back, **not the database**. The page warns when a version being undone changed
  stored data in a way the older one may not understand.
- It needs a hosting key for the app: `/dashboard/cicd` → Set up one-click rollback, or
  `RELEASE_HOSTING_KEY` for this site. It is stored encrypted, like Connections.

### Database changes that can be rolled back

Expand first, contract later. Release one adds the new column or table and writes both; a later
release, once nothing reads the old one, removes it. Apply the migration before the release that
needs it, so both the old and the new version work with the database at every moment.

## When something is stuck

- **A new version isn't going live.** The "Release gate" status on the commit says why. Pending:
  tests are running or it waits for an answer. Missing: `release.yml` didn't start; run it by hand
  with the commit and the address Vercel gave the build.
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

1. Copy `scripts/release.mjs` and the three `release*.yml` workflows; set `LIVE_URL`, and make the
   `test` stage deploy to and test the app's own test site. Copy `release-browser-tests.yml` too. Add the `report-start` and `report` jobs to its pull-request workflow.
2. Add `/api/version`, answering `{ "version": <first 12 characters of the commit> }`, and read-only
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
4. Check that `gitProviderOptions.disableRepositoryDispatchEvents` isn't true on that Vercel project, or
   as the team's default. If it is, GitHub never hears about a new version and nothing starts.
5. Every build of the repository starts `release.yml`, a test site's too. Its job runs only for production
   builds of `main`, and its concurrency group must make the same distinction: a skipped run in the
   shared group still pushes a waiting release out of the queue. If the repository feeds two Vercel
   projects, check the project as well, in both places.
6. Merge that, then add the "Release gate" deployment check to the app's Vercel project.
7. For one-click rollback, add a hosting key limited to that project on the CI/CD page.
