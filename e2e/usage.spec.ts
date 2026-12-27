import { expect, test, type BrowserContext } from "@playwright/test";
import { PDFDocument } from "@cantoo/pdf-lib";

/**
 * What the public site sends when it counts its own use: exactly these messages, never a file's name,
 * size or content, and nothing kept on the device. Automated browsers aren't counted, so this spec
 * hides that it is one.
 */
async function sentBy(context: BrowserContext) {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
  const sent: unknown[] = [];
  await context.route("**/api/usage", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  for (const apps of ["https://*.wonderapps.biz/**", "https://waysofwise.com/**"]) {
    await context.route(apps, (route) => route.fulfill({ contentType: "text/html", body: "ok" }));
  }
  return sent;
}

test("a visit, a tool used to the end and a click to an app are counted without anything about the file", async ({ context, page }) => {
  const sent = await sentBy(context);
  await page.goto("/", { referer: "https://www.google.com/" });
  await expect.poll(() => sent.length).toBe(1);
  await page.locator('a[href="/tools/merge-pdf"]').first().click();
  await page.locator(".tool[data-ready]").waitFor();

  const doc = await PDFDocument.create();
  doc.addPage();
  const buffer = Buffer.from(await doc.save());
  const files = ["private-1.pdf", "private-2.pdf"].map((name) => ({ name, mimeType: "application/pdf", buffer }));
  await page.setInputFiles("[data-drop] input", files);
  for (let i = 0; i < 2; i++) await Promise.all([page.waitForEvent("download"), page.click("[data-go]")]);
  const [app] = await Promise.all([context.waitForEvent("page"), page.locator("a.app-poster-cta").click()]);
  await app.waitForLoadState();
  // The app gets a plain address and learns only which site the visitor came from.
  expect(app.url()).toBe("https://waysofwise.com/");
  expect(await app.evaluate(() => document.referrer)).toBe(new URL("/", page.url()).href);

  await expect.poll(() => sent.length).toBe(5);
  expect(sent).toEqual([
    { kind: "view", page: "/", source: "Google" },
    { kind: "view", page: "/tools/merge-pdf" },
    { kind: "file", page: "/tools/merge-pdf", source: "Google" },
    { kind: "done", page: "/tools/merge-pdf", source: "Google" },
    { kind: "click", page: "/tools/merge-pdf", app: "waysofwise" },
  ]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("a reload isn't another visit, and private pages aren't counted", async ({ context, page }) => {
  const sent = await sentBy(context);
  await page.goto("/contact");
  await expect.poll(() => sent.length).toBe(1);
  await page.reload();
  await expect.poll(() => sent.length).toBe(2);
  await page.goto("/dashboard/login");
  await page.getByRole("heading").first().waitFor();
  expect(sent).toEqual([{ kind: "view", page: "/contact", source: "Direct or unknown" }, { kind: "view", page: "/contact" }]);
});
