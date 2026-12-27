import { expect, test } from "@playwright/test";

/** The pages a visitor opens first. Read only: these run against the live site. */
for (const path of ["/", "/tools/photo-resizer", "/tools/sign-pdf", "/portfolio", "/startups/wonderhome", "/startups/wonderworks", "/decks", "/appstracker", "/careers", "/contact", "/privacy"])
  test(`${path} opens, with a heading and no script error`, async ({ page }) => {
    // Pictures, and pages fetched ahead in case someone clicks, only use up hosting here.
    await page.route("**/*", (route) => {
      const r = route.request();
      const ahead = r.headers()["next-router-prefetch"] || r.headers()["purpose"] === "prefetch";
      return ahead || ["image", "media", "font"].includes(r.resourceType()) ? route.abort() : route.continue();
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1, h2").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
