import { expect, test } from "@playwright/test";

/**
 * The public engineering tracker: rendered from the latest recorded snapshot, then refreshed live
 * from each product's tracker on GitHub. Never zeros.
 */

test("the site under test reads the throwaway database, not the live one", async ({ request }) => {
  const html = await (await request.get("/appstracker")).text();
  // Only scripts/test-db.mjs records this module. Missing: the build came from `npm run build`; run without E2E_SKIP_BUILD.
  expect(html.includes("Sample module 1"), "the tracker page was not built from the test database").toBe(true);
});

/** What no public page may carry. */
const PRIVATE = /github|luvchakra|supabase|vercel|postgres|playwright|godaddy|\brepositor(y|ies)\b/i;
const PRODUCTS = ["WonderHome", "WonderWorks", "Wonder Creator", "WonderArk", "WonderID"];

test("the tracker shows all five products with real completion figures", async ({ page }) => {
  const live = page.waitForResponse("**/api/tracker");
  await page.goto("/appstracker");
  for (const name of PRODUCTS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  await live;
  // "N of M active stories" per product, none of them zero.
  const counts = await page.getByText(/\d[\d,]* of [\d,]+ active stories/).allInnerTexts();
  expect(counts.length).toBeGreaterThanOrEqual(5);
  for (const c of counts) expect(c, c).not.toMatch(/^0 of/);
});

test("a long unbroken word in a product's current focus doesn't widen the page on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/tracker", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    for (const r of json.results) r.currentFocus = "an_unbroken_identifier/".repeat(12);
    await route.fulfill({ response: res, json });
  });
  await page.goto("/appstracker");
  await expect(page.getByText(/an_unbroken_identifier/).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("the tracker and its API never name the code host, the stack or a person", async ({ page, request }) => {
  await page.goto("/appstracker");
  await expect(page.getByText(/^Source: /)).toHaveCount(5);
  expect(await page.content()).not.toMatch(PRIVATE);
  expect(await (await request.get("/api/tracker")).text()).not.toMatch(PRIVATE);
});

test("the live tracker API parses every product", async ({ request }) => {
  const res = await request.get("/api/tracker");
  expect(res.status()).toBe(200);
  const json = (await res.json()) as { results: { slug: string; ok: boolean; rows?: { total: number }[]; error?: string }[] };
  expect(json.results).toHaveLength(5);
  for (const r of json.results) {
    expect(r.ok, `${r.slug}: ${r.error ?? ""}`).toBe(true);
    expect(r.rows!.reduce((n, x) => n + x.total, 0), r.slug).toBeGreaterThan(0);
  }
});
