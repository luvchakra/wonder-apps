import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { makeSessionToken } from "../src/lib/dashboard/tokens";

test("look", async ({ browser }) => {
  test.setTimeout(240_000);
  const p = spawn("node", ["scripts/look-server.mjs", "3333"], { stdio: "inherit", env: { ...process.env } });
  try {
    await expect.poll(async () => fetch("http://localhost:3333/dashboard/login").then((r) => r.status, () => 0), { timeout: 120_000 }).toBe(200);
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, extraHTTPHeaders: { cookie: `wa_session=${makeSessionToken("e2e@example.invalid")}; wa_own=1` } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 300)));
      page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 300)));
      await page.goto("http://localhost:3333/dashboard?range=7d", { timeout: 90_000 });
      const s = page.getByRole("region", { name: "WonderWorks: Skill Up" });
      const top = s.locator("summary").first();
      await top.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `test-results/look-${width}-closed.jpg`, type: "jpeg", quality: 60 });
      console.log(width, "closed height", (await s.boundingBox())?.height);
      await top.click();
      await page.waitForTimeout(800);
      await s.screenshot({ path: `test-results/look-${width}-open.jpg`, type: "jpeg", quality: 60 });
      console.log(width, "open height", (await s.boundingBox())?.height);
      for (const n of ["Course by course", "What members want next", "By topic, level and format"]) await s.locator("summary", { hasText: n }).click();
      await page.waitForTimeout(500);
      await s.locator("details details").first().locator("..").screenshot({ path: `test-results/look-${width}-inner.jpg`, type: "jpeg", quality: 60 });
      console.log(width, "overflow", await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]), await s.evaluate((el) => [...el.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).length));
      await page.goto("http://localhost:3333/dashboard/wonderworks?range=7d&open=learning#learning", { timeout: 90_000 });
      await page.waitForTimeout(1000);
      await page.locator("#learning").screenshot({ path: `test-results/look-${width}-app.jpg`, type: "jpeg", quality: 50 });
      await ctx.close();
    }
    for (const f of readdirSync("test-results").filter((x) => x.endsWith(".jpg"))) {
      const b = readFileSync(`test-results/${f}`).toString("base64");
      for (let i = 0; i * 3000 < b.length; i++) console.log(`PIC ${f} ${i} ${b.slice(i * 3000, (i + 1) * 3000)}`);
    }
  } finally {
    p.kill("SIGTERM");
  }
});
