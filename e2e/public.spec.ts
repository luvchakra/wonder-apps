import { expect, test, type Page } from "@playwright/test";

/**
 * Every public page in the sitemap loads, has its heading, throws no script errors and fits a
 * phone screen. Runs on desktop and mobile. Read-only: these pages only read the site's copy.
 */

async function sitemapPaths(page: Page): Promise<string[]> {
  const res = await page.request.get("/sitemap.xml");
  expect(res.status()).toBe(200);
  const xml = await res.text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  expect(paths.length).toBeGreaterThanOrEqual(10);
  return paths;
}

test("every page in the sitemap renders with a heading and no script errors", async ({ page }) => {
  const paths = await sitemapPaths(page);
  for (const path of paths) {
    const errors: string[] = [];
    const onError = (e: Error) => errors.push(e.message);
    page.on("pageerror", onError);
    const res = await page.goto(path, { waitUntil: "load" });
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
    // Its own address, also in the preview shown when the link is shared.
    const address = path === "/" ? "" : path;
    await expect(page.locator('link[rel="canonical"]'), path).toHaveAttribute("href", new RegExp(`^https?://[^/]+${address}/?$`));
    await expect(page.locator('meta[property="og:url"]'), path).toHaveAttribute("content", new RegExp(`^https?://[^/]+${address}/?$`));
    await expect(page.locator('meta[property="og:image"]').first(), path).toHaveAttribute("content", /^https?:/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1);
    page.off("pageerror", onError);
    expect(errors, `${path} script errors`).toEqual([]);
  }
});

test("no public page or its source names the code host or the stack", async ({ page }) => {
  for (const path of await sitemapPaths(page)) {
    const html = await (await page.request.get(path)).text();
    const hit = html.match(/.{0,40}(github|luvchakra|supabase|vercel|postgres|playwright|godaddy|\brepositor(y|ies)\b).{0,40}/i);
    expect(hit?.[0], path).toBeUndefined();
  }
});

test("each deep dive links to its live product and carries its deck", async ({ page }) => {
  await page.goto("/decks");
  const links = await page.locator("main a[href^='/portfolio/']").evaluateAll((all) => all.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
  const deepDives = [...new Set(links)];
  expect(deepDives).toHaveLength(5);
  for (const path of deepDives) {
    await page.goto(path);
    const live = page.getByRole("link", { name: /open the live product/i }).first();
    await expect(live, path).toHaveAttribute("href", /^https:\/\/[a-z]+\.wonderapps\.biz/);
    await expect(page.locator("#deck"), path).toBeVisible();
    const pdf = page.getByRole("link", { name: /download the pdf/i });
    const href = await pdf.getAttribute("href");
    const file = await page.request.get(href!);
    expect(file.status(), `${path} deck PDF`).toBe(200);
    expect(file.headers()["content-type"]).toContain("pdf");
  }
});

test("each app's page is about its user, with nothing for investors", async ({ page }) => {
  const pages = (await sitemapPaths(page)).filter((p) => p.startsWith("/startups/"));
  expect(pages).toHaveLength(6);
  for (const path of pages) {
    await page.goto(path);
    const main = page.locator("main");
    await expect(main.getByRole("heading", { name: "What it does for you" }), path).toBeVisible();
    await expect(main.getByRole("link", { name: /^Open / }).first(), path).toHaveAttribute("href", /^https:\/\/([a-z]+\.wonderapps\.biz|waysofwise\.com)\//);
    expect(await main.innerText(), path).not.toMatch(/invest|\bdeck\b|market|funding|founder|traction|roadmap|\bCAGR\b|\bepics?\b/i);
    await expect(main.locator('a[href*="/portfolio"], a[href*="/decks"], a[href*="/appstracker"]'), path).toHaveCount(0);
  }
});

test("the portfolio page shows The Ways of the Wise and never counts the startups", async ({ page }) => {
  await page.goto("/portfolio");
  const chapter = page.locator("#waysofwise");
  await expect(chapter.getByRole("heading", { name: "The Ways of the Wise" })).toBeVisible();
  await expect(chapter.getByRole("link", { name: "Open the live product" })).toHaveAttribute("href", "https://waysofwise.com/");
  await expect(page.locator('main a[href*="/portfolio/waysofwise"]')).toHaveCount(0);
  const counted = /\b(five|six|seven|\d+)\s+(AI-native\s+|live\s+|software\s+)?(startups|apps|markets|products|companies)\b/i;
  expect(await page.locator("main").innerText()).not.toMatch(counted);
  expect(await page.locator("head").innerHTML()).not.toMatch(counted);
});

test("the footer, and nothing higher up, says the apps are free and where to send feedback", async ({ page }) => {
  const paths = ["/", ...(await sitemapPaths(page)).filter((p) => p.startsWith("/startups/"))];
  for (const path of paths) {
    await page.goto(path);
    const footer = page.getByRole("contentinfo");
    await expect(footer, path).toContainText("Free to use until 31 March 2027");
    await expect(footer.getByRole("link", { name: "Give feedback" }), path).toHaveAttribute("href", "/contact");
    await expect(page.locator("main").getByText("Use the apps, enjoy them"), path).toHaveCount(0);
  }
});

test("the old WonderAgent address goes to WonderID", async ({ page }) => {
  await page.goto("/startups/wonderagent");
  await expect(page).toHaveURL(/\/startups\/wonderid$/);
});

test("the old WonderJobs address and deck go to WonderWorks", async ({ page, request }) => {
  await page.goto("/startups/wonderjobs");
  await expect(page).toHaveURL(/\/startups\/wonderworks$/);
  const deck = await request.get("/decks/wonderjobs-investor-deck.pdf");
  expect(deck.status()).toBe(200);
  expect(new URL(deck.url()).pathname).toBe("/decks/wonderworks-investor-deck.pdf");
  for (const at of ["", "/wau?range=30d"]) {
    const old = await request.get(`/dashboard/wonderjobs${at}`, { maxRedirects: 0 });
    expect(old.headers().location.endsWith(`/dashboard/wonderworks${at}`), old.headers().location).toBe(true);
  }
  await page.goto("/contact?interest=wonderjobs");
  await expect(page.getByRole("button", { name: "WonderWorks" })).toHaveAttribute("aria-pressed", "true");
});

test("the old jobs. address forwards to the same page on works.", async ({ request }) => {
  for (const path of ["/", "/careers", "/startups/wonderagent?ref=old&x=1", "/dashboard"]) {
    const res = await request.get(path, { headers: { host: "jobs.wonderapps.biz" }, maxRedirects: 0 });
    expect(res.status(), path).toBe(308);
    expect(new URL(res.headers().location).href, path).toBe(`https://works.wonderapps.biz${path}`);
  }
  const own = await request.get("/careers", { maxRedirects: 0 });
  expect(own.status()).toBe(200);
});

test("every page but the home page offers a way back to it", async ({ page, isMobile }) => {
  test.skip(isMobile, "the Back button sits in the desktop nav bar and above the footer; checked once");
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^back/i })).toHaveCount(0);
  await page.goto("/decks");
  await page.getByRole("button", { name: /back to the wonderapps main page/i }).first().click();
  await expect(page).toHaveURL(/\/$/);
});

test("pages send the security headers and robots.txt opens the tools to AI assistants but not the investor pages", async ({ page }) => {
  const res = await page.request.get("/");
  const h = res.headers();
  expect(h["x-powered-by"]).toBeUndefined();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin");
  const robots = await (await page.request.get("/robots.txt")).text();
  const rules = (bot: string) => robots.split("\n\n").find((block) => block.includes(`User-Agent: ${bot}\n`))!;
  for (const bot of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot"]) {
    expect(rules(bot)).toContain("Allow: /\n");
    expect(rules(bot)).not.toMatch(/Disallow: \/(\n|$)/);
    for (const closed of ["/dashboard", "/decks", "/portfolio", "/appstracker"]) expect(rules(bot)).toContain(`Disallow: ${closed}`);
  }
  expect(rules("Bytespider")).toMatch(/Disallow: \/(\n|$)/);
  const list = await (await page.request.get("/llms.txt")).text();
  expect(list).toContain("/tools/merge-pdf)");
  expect(robots).toMatch(/User-Agent: \*\nAllow: \//);
});
