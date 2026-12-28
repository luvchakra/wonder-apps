# Free tools and our own ads

The home page and `/tools/<slug>` give away quick tools for files. They bring visitors from search
and advertise our own apps. There is no outside ad network.

## How a tool works

- `src/content/tools.ts`: one entry per page (title, description, steps, questions, related tools, which app is advertised). The sitemap and footer follow it.
- `src/components/tools/screens.tsx`: the controls, rendered on the server, found by their `data-*` hooks.
- `src/lib/tools/<tool>.ts`: the work, loaded by `ToolMount`. `image.ts`, `pdf.ts`, `writer.ts` (text and pictures onto PDF pages, any script) `reader.ts` (a PDF's words and their places) and `ui.ts` are shared.
- `ToolFinder` is the home page: a search box (`src/lib/tools/search.ts`, which knows everyday words for each job) over every tool. A new tool needs its slug in `categories` (`src/content/ads.ts`), its picture in `ToolArt.tsx` and its words in `search.ts`.
- `CategoryRibbon` lists the categories under the header, on the home page and every tool page.
- `FileCounter` below it takes a file and passes it to the chosen tool in memory (`handoff.ts`).
- `qr.ts` puts the visitor's own link or words in the code. Never route codes through a short link of ours: that is what makes other makers' codes expire.
- `fill.ts` puts live boxes over a PDF form's own fields and lets visitors write anywhere; `fill-save.ts` writes the file. `pdf-view.ts` shows pages for this and Sign PDF.
- `cutout.ts` (Remove background) uses two models in `public/cutout/worker.mjs`, which may use WebAssembly (its own policy in `next.config.ts`; the pages stay without). The quick one (4.5 MB, committed, sees 320 pixels) finds the subject, fills in what the other is unsure of, and is all that phones with little memory get. The fine one (44 MB, sees 1,024 pixels) does the hair and edges; it comes in two parts from our file host (`src/content/files-host.ts`), only once a photo is chosen, and the tool's page says so. If the host can't be reached the quick version stays, with a message. The page sends `Cross-Origin-Embedder-Policy`, so several processor cores can be used. `cutout-mask.ts` holds the rules that turn both answers into one clean mask. Both are Apache 2.0 (`public/cutout/LICENSE.txt`); several good models forbid commercial use or need more memory than a browser has, so check both before a swap. Judge a change on real photos (hair, pets, products, groups), never on one.
- `sharpen.ts` (Sharpen a blurry photo) runs a small Real-ESRGAN model (BSD 3-Clause, committed with its licence) in up to four `public/sharpen/worker.mjs` at once, each on one piece of the photo. It first shrinks the photo until its blur closes up (`shrinkFor` measures that), because the model adds detail to small sharp pictures, not to large soft ones. Never add a model that redraws faces: it makes up a person.
- `listen.ts` (Audio to text) runs Whisper base (MIT) in `public/listen/worker.mjs`; `speech.mjs` holds its sums. The model is about 77 MB, too large for this site's monthly allowance, so it is meant for `FILES_HOST` (`src/content/files-host.ts`), which only that worker may reach. The page first raises soft voices (`level`), because the model leaves them out. English only: Hindi was not good enough. The tests use a stand-in model, `e2e/fixtures/speech/make.py`.
- `scan.ts` (Image to Word and Excel) reads pictures with Tesseract (Apache 2.0; its language files MIT) in `public/reader/worker.js`, which has the same policy of its own. `page-layout.ts` turns the words into paragraphs or rows and columns; what is in the text box, corrected by the visitor, is what gets saved, with a tab between columns. PDFs that hold real text are not read as pictures. A doubtful letter or number is kept and shown, never dropped. In Hindi mode, a doubtful English word gets a second look from the Hindi reader alone.
- `scripts/copy-tool-files.mjs` copies the run-time files of pdf.js, the model runner and the text reader to `public/pdfjs/`, `public/cutout/run/` and `public/reader/` after every install; they are not committed.

Files never leave the browser. The privacy page says so and `e2e/tools.spec.ts` fails on any request that
isn't a page load, or anything kept in browser storage. `FilePromise` says it beside every file picker.
Opening a tool, adding a file and saving a result are counted as daily totals with nothing about
the file; `e2e/usage.spec.ts` checks the exact messages. If that ever changes, change the privacy page first.

Marketplace labels change without notice. The cut is found by the words "Tax Invoice", not by fixed
measures, and the visitor can move it. Real labels and statements hold people's details: never commit
one; tests make up their own.

`bank-parse.ts` works for any bank because it trusts nothing it reads: every balance must follow from the
one before, or the visitor gets a message and no file. Keep it that way; never add a "save anyway".
`resume-check.ts` shows which words were found. It gives no score and promises nothing about an employer.

## Being found in search

- A tool never changes what was asked without saying so: a size that can't be made is refused, a picture already under the limit is left alone, a PDF that was cut short is refused (it would open with pages missing), and a PDF whose maker locked it against changes is not unlocked without that lock's own password. Every tool must answer a broken file in plain words (`e2e/tools.spec.ts` tries each one).
- The founder's rule (2026-12-27): while a tool works it shows one clean progress bar and nothing else, no steps, previews or controls. No empty space either: the page follows right under the bar, and goes back to where the visitor was when the result shows. When everything is finished it shows the result, with Download right under the status line and settings that improve it below. In Remove background the whole picture, its choices and Download fit on one screen instead (`.fit` in `tools.css`): tabs, tap choices and swatches, no dropdowns; the brush paints only while its tab is open. Call `working(root, part, note)` (`ui.ts`) for that, and `say` when it ends. Give `part` only when it is measured (pages read, bytes loaded); otherwise the bar moves without a percentage. `note` is only for a large one-time download. Work that holds the page needs `await working(…)` first, or the bar is never drawn. The browser tests fail if anything else shows while the bar does. Stop, in Audio to text, is the one exception. A file picked before the tool's script has arrived shows the bar too, and a script that never arrives is told to the visitor (`ToolMount.tsx`).
- Fixed-size pages ("Compress image to 50 KB") are for search only: the home page, ribbon and footer leave them out (`isFixedSize`), and "Compress image to a set size" links to them.
- One page per real need, with something only that page has. Google treats near-identical pages that differ only in a number as doorway pages, so a new size page needs its own facts.
- Exam pages (`src/content/exams.ts`): one per exam whose organiser's own notice was read, all listed on `/tools/exam-photo-signature-size`. Each has facts only it has. Never add one from a coaching site, and read the notices again each season (`CHECKED`). Lists show the hub instead (`parentOf`).
- AI assistants may read the tools and app pages (`robots.ts`); `/llms.txt` lists the tools for them.
- `npm run indexnow` tells Bing and others about the pages once they are live. Its key is the 32-letter file in `public/`, public on purpose. Google takes no part: it reads the sitemap, submitted in Search Console on 2026-12-27.
- `src/content/asked-sizes.ts`: sizes real forms ask for, each read in the publisher's own document.
- Titles use the words people type ("compress or resize image to 50 KB"), up to 65 characters.
- No FAQ or how-to markup for search: Google stopped showing both. No star ratings: we have no reviews.
- The sitemap follows `tools.ts`. Google Search Console shows which searches find us; let it decide the next tool.

## Support line

`SupportLine` is one small line under the advert on each tool page and under the tools on the home page
(founder's wish, 2026-12-27: subtle). Its words and address are `support` (`text`, `label`, `url`) in the
`site/main` document: without it nothing shows, and removing it takes the line down within about ten
minutes, no release needed. The address can only be a Razorpay-hosted payment page; no payment code or key
is on this site. Support is optional and buys nothing: never call it a donation to charity, never ask in a
pop-up or before a download. Before adding the address, pay ₹1 and check that no person's name shows, and
that the privacy page and terms cover it.

## Ads

- `src/content/ads.ts` holds the words of the ads on tool pages. On the home page each row of up to three tools is followed by one advert for a live feature (`categories`), never the same one twice, and each app has a card at the end. WonderWorks and The Ways of the Wise are ready to promote, so they get most adverts, on the home page and on tool pages (`app` in `tools.ts`), and the first two cards; the other apps appear once or twice. An advert need not fit the tool beside it. Say only what the product does today; no user counts, ratings, reviews or prices.
- Tools are yellow (`--tool`), ads sit on a soft tint of the app's colour (never a dark or strong block), with the app's logo and picture, and always say whose app it is, so an ad never looks like a tool's button. On a tool page the ad comes after the tool and its result.
- The home page's card for each app (`cards` in `ads.ts`) has its picture, what it does, three points and a few facts, always on a light tint: stacked on a phone, wide with a second picture on a computer. WonderID's repeats only what its own public page says.
- The Ways of the Wise has no `startup` document (no deck, market figures or tracker), so its name, address and picture are in `src/content/ways-of-wise.ts`.
- Our adverts carry no class or label named like an outside advert (`ad-strip`, `app-ad`): ad blockers hide those.
- Each app's social handles show in the footer, on its home page card, in every advert for it, in its portfolio chapter on its investor deep dive and on its own page. They all come from one place, the channels in the portal's Marketing menu, through `public.social_accounts()`: add the channel's link there and set it to On or Paused, and it appears everywhere within about ten minutes. Off hides it. WonderID is left out while its marketing is on hold. WonderApps' own accounts, not an app's, are `accounts` in `src/content/site.ts`; they show in the footer and above the app cards.
- Links to the apps are plain addresses: no `utm_` tags, and `rel="noopener"` without `noreferrer`, so an app can see the visitor came from this site.
- WonderID has no ad while its marketing is on hold; the home page's card shows only its name and tagline.

## The old home page

It is whole at `src/app/portfolio/page.tsx`. To bring it back, move it to `src/app/page.tsx` and remove
`robots` from its metadata. Old links to its sections (`/#portfolio`, `/#founder`) are sent on by `OldHomeLinks`.
