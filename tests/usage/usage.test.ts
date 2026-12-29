import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server";
import { sourceOf } from "../../src/lib/usage/client";
import { countsFor, pageKey } from "../../src/lib/usage/events";

/** From a visitor's message to the WonderApps dashboard page, through a throwaway database. */

const PHONE = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const COMPUTER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";

test("only known names are counted, whatever a browser sends", () => {
  assert.equal(pageKey("/tools/merge-pdf/"), "/tools/merge-pdf");
  assert.equal(pageKey("/careers/abc"), "/careers");
  assert.equal(pageKey("/someone@example.com"), "/other");
  assert.equal(pageKey("/dashboard/plans"), null);
  assert.equal(pageKey("/careers/status"), null);
  assert.deepEqual(countsFor({ kind: "view", page: "/", source: "Google", extra: "x" }, PHONE), [
    { kind: "view", name: "/", detail: "" },
    { kind: "visit", name: "Google", detail: "Phone" },
  ]);
  assert.deepEqual(countsFor({ kind: "view", page: "/", source: "someone's site" }, PHONE), []);
  assert.deepEqual(countsFor({ kind: "done", page: "/contact" }, PHONE), []);
  assert.deepEqual(countsFor({ kind: "view", page: "/" }, "Mozilla/5.0 (compatible; Googlebot/2.1)"), []);
  assert.deepEqual(countsFor("nonsense", PHONE), []);
  assert.deepEqual(countsFor({ kind: "file", page: "/tools/merge-pdf", source: "Google", after: "/tools/split-pdf" }, PHONE), [
    { kind: "file", name: "/tools/merge-pdf", detail: "Phone|Google" },
    { kind: "next", name: "/tools/merge-pdf", detail: "/tools/split-pdf" },
  ]);
  assert.deepEqual(countsFor({ kind: "done", page: "/tools/merge-pdf", after: "/someone@example.com" }, PHONE), [{ kind: "done", name: "/tools/merge-pdf", detail: "Phone|" }]);
});

test("a visitor's origin becomes a kind of website, never an address", () => {
  assert.equal(sourceOf("https://www.google.co.in/", ""), "Google");
  assert.equal(sourceOf("https://mail.google.com/", ""), "Email");
  assert.equal(sourceOf("https://m.youtube.com/watch", ""), "YouTube");
  assert.equal(sourceOf("https://t.co/abc", ""), "X");
  assert.equal(sourceOf("https://netflix.com/", ""), "Other websites");
  assert.equal(sourceOf("https://home.wonderapps.biz/", ""), "Our own apps");
  assert.equal(sourceOf("", "?utm_source=instagram"), "Instagram");
  assert.equal(sourceOf("", "?utm_source=ig&utm_medium=social&utm_content=link_in_bio"), "Instagram");
  assert.equal(sourceOf("", "?utm_source=fb"), "Facebook");
  assert.equal(sourceOf("https://a.example/", ""), "Other websites");
  assert.equal(sourceOf("", ""), "Direct or unknown");
});

let db: { url: string; dbUrl: string; writeKey: string; stop: () => Promise<void> };
before(async () => {
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  db = await startTestDb();
  process.env.WONDERAPPS_SUPABASE_URL = db.url;
  process.env.PROGRESS_WRITE_KEY = db.writeKey;
});
after(async () => {
  await db?.stop();
});

test("messages become daily totals, and the dashboard's numbers", async () => {
  const { POST } = await import("../../src/app/api/usage/route");
  const { collectSnapshot } = await import("../../src/lib/dashboard/db");
  const { cookieNames } = await import("../../src/lib/dashboard/config");
  const { wonderapps } = await import("../../src/lib/dashboard/apps/wonderapps");
  const { lastDays } = await import("../../src/lib/dashboard/window");
  const w = lastDays(30, "Asia/Kolkata");
  const send = (body: unknown, ua = PHONE, site = "same-origin") =>
    POST(new NextRequest("https://wonderapps.biz/api/usage", { method: "POST", body: JSON.stringify(body), headers: { "user-agent": ua, "sec-fetch-site": site } }));

  const empty = await collectSnapshot(wonderapps, w);
  assert.deepEqual([empty.status, empty.results.visits], ["ok", { id: "visits", kind: "stat", value: null, prev: null }]); // unknown, not zero

  const tool = "/tools/merge-pdf";
  for (const [body, ua] of [
    [{ kind: "view", page: "/", source: "Google" }, PHONE],
    [{ kind: "view", page: tool }, PHONE],
    [{ kind: "file", page: tool, source: "Google", after: "/tools/split-pdf" }, PHONE],
    [{ kind: "failed", page: tool, source: "Google" }, PHONE],
    [{ kind: "done", page: tool }, PHONE],
    [{ kind: "click", page: tool, app: "ark" }, PHONE],
    [{ kind: "view", page: "/", source: "Direct or unknown" }, COMPUTER],
  ] as const)
    assert.equal((await send(body, ua)).status, 204);
  await send({ kind: "view", page: "/" }, PHONE, "cross-site");
  // A browser that has been signed in to the portal is ours, also after signing out.
  await POST(new NextRequest("https://wonderapps.biz/api/usage", { method: "POST", body: JSON.stringify({ kind: "view", page: "/", source: "Google" }), headers: { "user-agent": PHONE, "sec-fetch-site": "same-origin", cookie: `${cookieNames().own}=1` } }));

  const s = await collectSnapshot(wonderapps, w);
  const value = (id: string) => (s.results[id] as { value: number }).value;
  assert.deepEqual(["visits", "page-views", "tools-opened", "tools-finished", "app-clicks", "phone-share"].map(value), [2, 3, 1, 1, 1, 50]);
  assert.equal((s.results.visits as { prev: number | null }).prev, null); // nothing was counted before
  assert.equal((s.results["visits-per-day"] as { points: unknown[] }).points.length, 1); // from the first day only
  assert.deepEqual((s.results["top-pages"] as { items: unknown }).items, [{ label: "Home page", value: 2 }, { label: "Merge PDF", value: 1 }]);
  assert.deepEqual((s.results["tool-funnel"] as { steps: { value: number }[] }).steps.map((x) => x.value), [1, 1, 1]);
  assert.deepEqual((s.results["clicks-by-app"] as { items: unknown }).items, [{ label: "WonderArk", value: 1 }]);
  assert.deepEqual((s.results["tool-users-from"] as { items: unknown }).items, [{ label: "Google", value: 1 }]);

  const { ToolUses } = await import("../../src/components/dashboard/ToolUses");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const lines = renderToStaticMarkup(await ToolUses({ w })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(lines, /Merge PDF used 1, saved 1, errors 1 .*came from Google\..*after: Split PDF.*Went on to: WonderArk/);
  assert.match(s.note ?? "", /^Counting began on /);
});

test("the totals can't be read or changed without the key", async () => {
  const call = (fn: string, body: object) => fetch(`${db.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ write_key: "wrong", ...body }) });
  assert.ok((await call("site_usage", { p_from: "2026-01-01", p_to: "2026-12-31" })).status >= 400);
  assert.ok((await call("record_site_usage", { p_day: new Date().toISOString().slice(0, 10), p_kind: "view", p_name: "/" })).status >= 400);
});

test("the first days, which mixed in our own visits, stay stored and are left out of what the dashboard shows", async () => {
  const { Client } = await import("pg");
  const { readSiteUsage } = await import("../../src/lib/usage/read");
  const c = new Client({ connectionString: db.dbUrl });
  await c.connect();
  await c.query("INSERT INTO private.site_usage (day, kind, name, detail, n) VALUES ('2026-12-28', 'visit', 'YouTube', 'Computer', 80), ('2026-12-30', 'visit', 'YouTube', 'Phone', 2) ON CONFLICT (day, kind, name, detail) DO UPDATE SET n = excluded.n");
  const u = await readSiteUsage(db.writeKey, "2026-12-01", "2026-12-31");
  assert.equal(u.since, "2026-12-29");
  assert.deepEqual(u.rows.filter((r) => r.kind === "visit" && r.name === "YouTube").map((r) => [r.day, r.n]), [["2026-12-30", 2]]);
  assert.equal((await c.query("SELECT n::int FROM private.site_usage WHERE day = '2026-12-28'")).rows[0].n, 80);
  await c.end();
});
