import { expect, test } from "@playwright/test";
import { APP_TABS, MORE, TABS } from "../src/lib/dashboard/menu";
import { makeSessionToken } from "../src/lib/dashboard/tokens";

/**
 * The private dashboard: closed without a session, and readable with one. The session is minted
 * for a throwaway address with the per-run secret from playwright.config.ts, so it works only
 * against the test server. No write key is configured there, so the dashboard has no stored
 * numbers and shows its empty state; the development trends read the public tracker history.
 */

const COOKIE = "__Host-wa_session"; // next start runs in production mode

test.describe("without a session", () => {
  test("every dashboard page sends you to sign in", async ({ page }) => {
    for (const path of ["/dashboard", "/dashboard/development", "/dashboard/wonderid", "/dashboard/newsletter", "/dashboard/plans", "/dashboard/plans/market", "/dashboard/plans/documents/any", "/dashboard/users", "/dashboard/tickets", "/dashboard/tickets/map", "/dashboard/tickets/board", "/dashboard/tickets/APP-1", "/dashboard/tickets/changes", "/dashboard/tickets/changes/1", "/dashboard/cicd", "/dashboard/connections", "/dashboard/emails", "/dashboard/promotions", "/dashboard/marketing", "/dashboard/marketing/youtube", "/dashboard/marketing/upload", "/dashboard/pitch", "/dashboard/pitch/any", "/dashboard/more", "/dashboard/waysofwise", "/dashboard/waysofwise/wau", "/dashboard/print/any/deck"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/dashboard\/login/);
    }
    await expect(page.getByRole("button", { name: /email me a sign-in link|send/i })).toBeVisible();
  });

  test("Google sign-in leads to Google's account chooser and comes back here", async ({ page, request }) => {
    await page.goto("/dashboard/login");
    const button = page.getByRole("link", { name: "Continue with Google" });
    await expect(button).toBeVisible();
    const res = await request.get((await button.getAttribute("href"))!, { maxRedirects: 0 });
    expect(res.status()).toBe(303);
    const to = new URL(res.headers().location);
    expect(to.origin).toBe("https://accounts.google.com");
    expect(to.searchParams.get("redirect_uri")).toMatch(/\/api\/dashboard\/auth\/google\/callback$/);
    expect(res.headers()["set-cookie"]).toContain("__Host-wa_google=");
  });

  test("a Google answer this browser didn't ask for is refused", async ({ request }) => {
    const res = await request.get("/api/dashboard/auth/google/callback?code=x&state=y", { maxRedirects: 0 });
    expect(res.status()).toBe(303);
    expect(res.headers().location).toMatch(/\/dashboard\/login\?e=google$/);
    expect(res.headers()["set-cookie"] ?? "").not.toContain("wa_session");
  });

  test("dashboard and cron endpoints refuse anonymous calls", async ({ request }) => {
    for (const path of ["/api/dashboard/newsletter/preview", "/api/dashboard/tickets/file/00000000-0000-4000-8000-000000000000", "/api/dashboard/pitch/any/deck.pptx", "/api/dashboard/pitch/image/any", "/api/cron/progress", "/api/cron/dashboard", "/api/cron/newsletter?cadence=weekly", "/api/cron/tickets?edition=morning", "/api/cron/email-check", "/api/cron/releases", "/api/cron/notices", "/api/cron/uploads", "/api/dashboard/marketing/youtube/queue?channel=UC1234567890123456789012"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([401, 403, 405, 503, 307], `${path} → ${res.status()}`).toContain(res.status());
    }
  });

  test("a ticket answer link without a valid token shows no ticket and saves nothing", async ({ page, request }) => {
    await page.goto("/ticket-answer?t=nonsense&a=approve");
    await expect(page.getByRole("heading", { name: "Can’t open this ticket" })).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    const res = await request.post("/api/ticket-answer", { multipart: { t: "nonsense", answer: "approve" }, maxRedirects: 0 });
    expect(res.headers().location).toContain("problem=expired");
  });

  test("a signed-in browser is marked as ours, so it isn't counted as a visitor", async ({ request }) => {
    const marked = async (cookie?: string) => (await request.get("/dashboard/login", { maxRedirects: 0, ...(cookie ? { headers: { cookie } } : {}) })).headers()["set-cookie"] ?? "";
    expect(await marked()).not.toContain("wa_own");
    expect(await marked(`${COOKIE}=${makeSessionToken("e2e@example.invalid")}`)).toContain("__Host-wa_own=1");
  });

  test("refresh refuses anonymous calls", async ({ request }) => {
    const res = await request.post("/api/dashboard/refresh", { maxRedirects: 0 });
    expect([401, 403, 307], `refresh → ${res.status()}`).toContain(res.status());
  });

  test("plans can't be changed or loaded anonymously", async ({ request }) => {
    const res = await request.post("/api/dashboard/plans", { data: { action: "import", file: { records: [] } }, maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });

  test("promotional email can't be sent or set up anonymously", async ({ request }) => {
    const res = await request.post("/api/dashboard/promotions", { data: { action: "test", id: "any" }, maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });

  test("releases can't be reported, approved or rolled back anonymously", async ({ request }) => {
    const report = await request.post("/api/releases", { data: { action: "base" }, headers: { authorization: "Bearer nonsense" }, maxRedirects: 0 });
    expect(report.status()).toBe(401);
    const answer = await request.post("/api/dashboard/releases", { data: { action: "answer", id: 1, answer: "approved" }, maxRedirects: 0 });
    expect(answer.status()).toBe(401);
  });

  test("the link in a release email comes back to its change request after signing in", async ({ page }) => {
    await page.goto("/dashboard/tickets/changes/7");
    await expect(page).toHaveURL(/\/dashboard\/login\?.*to=change-7/);
    await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/dashboard/auth/google?to=change-7");
  });

  test("a credential sheet can't be uploaded anonymously", async ({ request }) => {
    const res = await request.post("/api/dashboard/connections", { multipart: { file: { name: "x.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") } }, maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });

  test("connections can't be read or changed anonymously", async ({ request }) => {
    const res = await request.post("/api/dashboard/connections/entries", { data: { action: "open" }, maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });

  test("the users of the apps can't be read anonymously", async ({ request }) => {
    const res = await request.post("/api/dashboard/users", { data: { app: null, sort: "joined", page: 1, q: "" }, maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });

  test("marketing can't be changed anonymously", async ({ request }) => {
    const res = await request.post("/api/dashboard/marketing", { data: { action: "pause", paused: false, version: 0 }, maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });

  test("finances can't be read or changed anonymously", async ({ request }) => {
    for (const res of [await request.get("/api/dashboard/finances", { maxRedirects: 0 }), await request.get("/api/dashboard/finances/file/11111111-1111-4111-8111-111111111111", { maxRedirects: 0 }), await request.post("/api/dashboard/finances", { data: { action: "close", day: null }, maxRedirects: 0 })]) expect(res.status()).toBe(401);
  });

  test("masking stored sheets again refuses anonymous calls", async ({ request }) => {
    expect([401, 503]).toContain((await request.post("/api/cron/connections")).status());
  });

  test("search engines are told to stay out of the dashboard", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/Disallow: \/dashboard/);
  });
});

test.describe("with a session", () => {
  test.beforeEach(async ({ context }) => {
    const token = makeSessionToken("e2e@example.invalid");
    expect(token, "DASHBOARD_SESSION_SECRET must be set by playwright.config.ts").toBeTruthy();
    // With the mark of our own browsers, or the page would set it and the browser would send that instead of this header.
    await context.setExtraHTTPHeaders({ cookie: `${COOKIE}=${token}; __Host-wa_own=1` });
  });

  test("The shared overview opens with what needs you, a Refresh button and an empty state when nothing is stored", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("button", { name: "Refresh" })).toBeVisible();
    // Nothing can be read here, and that is never shown as "nothing needs you".
    const needs = page.getByRole("region", { name: "Needs you" });
    await expect(needs.getByText("Couldn't be read just now")).toHaveCount(3);
    await expect(needs.getByText("Nothing right now")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "No numbers to show yet" })).toBeVisible();
  });

  test("a product page shows the empty state too", async ({ page }) => {
    for (const slug of ["wonderid", "wonderapps", "waysofwise"]) {
      await page.goto(`/dashboard/${slug}`);
      await expect(page.getByRole("heading", { name: "No numbers to show yet" })).toBeVisible();
    }
    // Without stored numbers an app still has its name and its glance.
    await expect(page.getByRole("heading", { name: "The Ways of the Wise" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "At a glance" }).getByRole("link")).toHaveCount(4);
  });

  test("a Shared tab and one per app lead to every module, on a computer and a phone", async ({ page }) => {
    test.setTimeout(240_000);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/dashboard");
      const nav = page.getByRole("navigation", { name: "Dashboard", exact: true });
      const tabs = TABS.map((t) => nav.getByRole("link", { name: t.name, exact: true }));
      for (const tab of tabs) await expect(tab).toBeInViewport({ ratio: 1 });
      // Every view on the computer; on a phone the first of each module, in two tabs.
      for (const [i, t] of TABS.entries()) {
        if (width === 390 && i > 1) break;
        await tabs[i].click();
        await expect(tabs[i]).toHaveAttribute("aria-current", "true");
        for (const m of t.modules) {
          const link = page.getByRole("link", { name: m.label, exact: true, includeHidden: false }).and(page.locator("nav[aria-label=Dashboard] a, nav[aria-label$=modules] a")).filter({ visible: true });
          await link.click();
          await expect(link).toHaveAttribute("aria-current", "page");
          for (const v of width === 390 ? m.views.slice(0, 1) : m.views) {
            if (m.views.length > 1) await page.getByRole("navigation", { name: m.label, exact: true }).getByRole("link", { name: v.label, exact: true }).click();
            await expect(page).toHaveURL((u) => `${u.pathname}${u.search}` === v.href);
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            await expect(tabs[i]).toHaveAttribute("aria-current", "true");
          }
        }
      }
    }
  });

  test("pages taken off the menu are one tap away", async ({ page }) => {
    for (const m of MORE) {
      await page.goto("/dashboard/more");
      await page.getByRole("link", { name: m.label }).click();
      await expect(page).toHaveURL(new RegExp(`${m.href}$`));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });

  test("older addresses open the app's tab", async ({ page }) => {
    const works = page.getByRole("navigation", { name: "Dashboard", exact: true }).getByRole("link", { name: APP_TABS[0].name, exact: true });
    for (const path of ["/dashboard/marketing/activities?app=wonderworks", "/dashboard/tickets?app=works", "/dashboard/plans/market?app=works", "/dashboard/careers"]) {
      await page.goto(path);
      await expect(works, path).toHaveAttribute("aria-current", "true");
    }
  });

  test("every plans page opens and says why there is nothing to show", async ({ page }) => {
    for (const path of ["", "/market", "/shortlist", "/documents", "/backlog", "?app=works"]) {
      await page.goto(`/dashboard/plans${path}`);
      await expect(page.getByRole("heading", { name: "Plans aren't available on this deployment" })).toBeVisible();
    }
  });

  test("the tickets pages open and say why there is nothing to show", async ({ page }) => {
    await page.goto("/dashboard/tickets");
    await expect(page).toHaveURL(/\/dashboard\/tickets$/);
    await expect(page.getByRole("heading", { name: "Plans aren't available on this deployment" })).toBeVisible();
    await page.goto("/dashboard/tickets/app-1");
    await expect(page.getByRole("heading", { name: "APP-1" })).toBeVisible();
    await expect(page).toHaveTitle("APP-1 · WonderApps portal");
  });

  test("Releases and the change requests open and say why there is nothing to show", async ({ page }) => {
    await page.goto("/dashboard/cicd");
    await expect(page).toHaveURL(/\/dashboard\/cicd$/);
    await expect(page.getByRole("heading", { name: "Releases", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: /aren.t available on this deployment/ })).toBeVisible();
    const tab = page.getByRole("link", { name: "Change requests", exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: /aren.t available on this deployment/ })).toBeVisible();
  });

  test("a release answer from another site is refused", async ({ request }) => {
    const res = await request.post("/api/dashboard/releases", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("Pitch decks opens and says why there is nothing to show", async ({ page }) => {
    await page.goto("/dashboard/pitch");
    await expect(page).toHaveURL(/\/dashboard\/pitch$/);
    await expect(page.getByRole("heading", { name: "Pitch decks aren't available on this deployment" })).toBeVisible();
  });

  test("a pitch deck change from another site is refused", async ({ request }) => {
    const res = await request.post("/api/dashboard/pitch", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("Connections opens and says why nothing can be stored", async ({ page }) => {
    await page.goto("/dashboard/connections");
    await expect(page).toHaveURL(/\/dashboard\/connections$/);
    await expect(page.getByRole("heading", { name: "Connections isn't available on this deployment" })).toBeVisible();
  });

  test("Emails opens and says why no address can be changed", async ({ page, request }) => {
    await page.goto("/dashboard/emails");
    await expect(page).toHaveURL(/\/dashboard\/emails$/);
    await expect(page.getByRole("heading", { name: "Emails aren't available on this deployment" })).toBeVisible();
    const res = await request.post("/api/dashboard/emails", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("Finances opens and says why there is nothing to show", async ({ page, request }) => {
    for (const path of ["", "?app=ark", "/audit", "/audit?app=ark", "/new", "/1"]) {
      await page.goto(`/dashboard/finances${path}`);
      await expect(page.getByRole("heading", { name: "Finances aren't available on this deployment" })).toBeVisible();
    }
    const res = await request.post("/api/dashboard/finances", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("Promotions opens and says why nothing can be sent", async ({ page }) => {
    await page.goto("/dashboard/promotions");
    await expect(page).toHaveURL(/\/dashboard\/promotions$/);
    await expect(page.getByRole("heading", { name: "Promotions aren't available on this deployment" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Review and send" })).toHaveCount(0);
  });

  test("a promotional email from another site is refused", async ({ request }) => {
    const res = await request.post("/api/dashboard/promotions", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("the Marketing pages open and say why there is nothing to show", async ({ page }) => {
    for (const path of ["", "/plan", "/controls", "/youtube", "/instagram", "/activities", "/analysis", "/members", "/upload"])
      for (const app of ["", "?app=wonderworks"]) {
        await page.goto(`/dashboard/marketing${path}${app}`);
        await expect(page.getByRole("heading", { name: "Marketing isn't available on this deployment" })).toBeVisible();
      }
    expect((await page.request.get("/dashboard/marketing/unknown")).status()).toBe(404);
  });

  test("Users says why an app's users can't be shown, for all apps and for one", async ({ page, request }) => {
    await page.goto("/dashboard/users");
    await expect(page.getByText("WonderWorks: Not connected")).toBeVisible();
    await page.getByRole("list", { name: "Users per app" }).getByRole("link", { name: "WonderWorks" }).click();
    await expect(page).toHaveURL(/\/dashboard\/users\?app=works$/);
    await expect(page.getByText("WonderWorks: Not connected")).toBeVisible();
    await expect(page.getByText("WonderHome: Not connected")).toHaveCount(0);
    const res = await request.post("/api/dashboard/users", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("a link from the Overview opens Users with its filter, and the filter can be changed", async ({ page }) => {
    await page.goto("/dashboard/users?app=works&show=new&range=7d");
    const who = page.getByRole("combobox", { name: "Who" });
    await expect(who).toHaveValue("7d");
    const asked = page.waitForRequest((r) => r.url().endsWith("/api/dashboard/users") && r.postDataJSON().show === "active");
    await who.selectOption("active");
    expect((await asked).postDataJSON()).toMatchObject({ app: "wonderworks", show: "active", page: 1 });
  });

  test("a number card opens the page with what it counts, inside its app's tab", async ({ page }) => {
    await page.goto("/dashboard/wonderapps/visits?range=30d");
    await expect(page.getByRole("heading", { level: 1, name: "Visits" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to WonderApps" })).toHaveAttribute("href", "/dashboard/wonderapps?range=30d");
    expect((await page.goto("/dashboard/wonderapps/not-a-number"))?.status()).toBe(404);
  });

  test("a marketing change from another site is refused", async ({ request }) => {
    const res = await request.post("/api/dashboard/marketing", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("signing in again before passwords are shown is offered to someone already signed in", async ({ page }) => {
    await page.goto("/dashboard/login?to=connections");
    await expect(page.getByRole("heading", { name: "Sign in again" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "/api/dashboard/auth/google?to=connections");
  });

  test("an upload from another site is refused", async ({ request }) => {
    const res = await request.post("/api/dashboard/connections", { multipart: { action: "remove" }, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("a plans change from another site is refused", async ({ request }) => {
    const res = await request.post("/api/dashboard/plans", { data: {}, headers: { cookie: `${COOKIE}=${makeSessionToken("e2e@example.invalid")}`, "Sec-Fetch-Site": "cross-site" } });
    expect(res.status()).toBe(403);
  });

  test("development shows the portfolio trends", async ({ page }) => {
    await page.goto("/dashboard/development");
    for (const title of ["Completion over time", "Stories done over time"]) {
      const card = page.locator("section", { has: page.getByRole("heading", { name: title }) });
      await expect(card.locator("svg[role=img]"), title).toBeVisible();
    }
    // One line per product, each in the legend.
    for (const name of ["WonderHome", "WonderWorks", "Wonder Creator", "WonderArk", "WonderID"])
      await expect(page.locator("section", { has: page.getByRole("heading", { name: "Completion over time" }) }).getByText(name)).toBeVisible();
  });

  test("a product's development page shows its trend and what moved", async ({ page }) => {
    await page.goto("/dashboard/development/wonderid");
    await expect(page.getByRole("heading", { name: "Done and in scope over time" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Moved in the last 7 days" })).toBeVisible();
    await expect(page.getByText(/% built/)).toBeVisible();
  });
});
