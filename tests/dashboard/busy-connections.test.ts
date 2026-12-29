import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { AppDashboard, MetricDef } from "../../src/lib/dashboard/types";

/** Each app gives the portal's login about five connections. Readings that overlap must wait, not lose numbers. */
let stop: (() => Promise<void>) | undefined;
let base = "";
before(async () => {
  const { Client } = await import("pg");
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  const db = await startTestDb();
  stop = db.stop;
  const c = new Client({ connectionString: db.dbUrl });
  await c.connect();
  await c.query("CREATE ROLE few LOGIN CONNECTION LIMIT 2");
  await c.end();
  const url = new URL(db.dbUrl);
  url.username = "few";
  base = url.href;
});
after(() => stop?.());

test("two readings at once share a login with two connections and both come out whole", { timeout: 60_000 }, async () => {
  const { collectSnapshot, readTotals } = await import("../../src/lib/dashboard/db");
  const { lastDays } = await import("../../src/lib/dashboard/window");
  const metrics = Array.from({ length: 12 }, (_, i): MetricDef => ({ id: `m${i}`, kind: "stat", section: "audience", label: "m", format: "int", sql: `SELECT ${i} AS value FROM pg_sleep(0.1)` }));
  // Two slugs are two pools, as two servers of ours would have.
  const reading = (slug: string) => {
    process.env.FEW_DATABASE_URL = base;
    return collectSnapshot({ slug, envVar: "FEW_DATABASE_URL", focus: "", activeDefinition: "", metrics } as AppDashboard, lastDays(7, "Asia/Kolkata"));
  };
  const both = await Promise.all([reading("few-a"), reading("few-b"), readTotals({ slug: "few-c", envVar: "FEW_DATABASE_URL" }, "SELECT 1 AS x")]);
  assert.deepEqual([both[0].status, both[1].status, both[2]], ["ok", "ok", [{ x: 1 }]]);
});
