import { expect, test } from "@playwright/test";

/** The parts behind the pages. Nothing here signs in, sends or saves. */
test("it is the version being released", async ({ request }) => {
  test.skip(!process.env.RELEASE_SHA, "No version to compare with.");
  const { version } = await (await request.get("/api/version")).json();
  expect(process.env.RELEASE_SHA!.slice(0, version.length)).toBe(version);
});

test("the dashboard is closed to visitors", async ({ page, request }) => {
  await page.goto("/dashboard/cicd");
  await expect(page).toHaveURL(/\/dashboard\/login/);
  expect((await request.get("/api/dashboard/newsletter/preview", { maxRedirects: 0 })).status()).toBe(401);
});

test("the contact form's service answers and refuses an empty message", async ({ request }) => {
  expect((await request.post("/api/contact", { data: {} })).status()).toBe(422);
});

test("the site reads its database", async ({ request }) => {
  const res = await request.get("/appstracker");
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("WonderHome");
});
