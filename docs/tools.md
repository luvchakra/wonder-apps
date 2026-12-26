# Free tools and our own ads

The home page and `/tools/<slug>` give away quick PDF and image tools. They bring visitors from search
and advertise our own apps. There is no outside ad network.

## How a tool works

- `src/content/tools.ts`: one entry per page (title, description, steps, questions, related tools, which app is advertised). The sitemap and footer follow it.
- `src/components/tools/screens.tsx`: the controls, rendered on the server, found by their `data-*` hooks.
- `src/lib/tools/<tool>.ts`: the work, loaded by `ToolMount`. `image.ts`, `pdf.ts` and `ui.ts` are shared.
- `FileCounter` on the home page takes a file and passes it to the chosen tool in memory (`handoff.ts`).
- `scripts/copy-pdfjs.mjs` copies pdf.js's run-time files to `public/pdfjs/` after every install; they are not committed.

Files never leave the browser. The privacy page says so and `e2e/tools.spec.ts` fails on any request that
isn't a page load. Opening a tool, adding a file and saving a result are counted as daily totals with nothing about
the file; `e2e/usage.spec.ts` checks the exact messages. If that ever changes, change the privacy page first.

## Ads

- `src/content/ads.ts` holds the words and which jobs on the home page go with which app. Say only what the product does today; no user counts, ratings, reviews or prices.
- Tools are yellow (`--tool`), ads take the app's colour and always say whose app it is, so an ad never looks like a tool's button. On a tool page the ad comes after the tool and its result.
- WonderID has no ad while its marketing is on hold; the home page's list shows only its name and tagline.

## The old home page

It is whole at `src/app/portfolio/page.tsx`. To bring it back, move it to `src/app/page.tsx` and remove
`robots` from its metadata. Old links to its sections (`/#portfolio`, `/#founder`) are sent on by `OldHomeLinks`.
