import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { waysofwise } from "@/lib/dashboard/apps/waysofwise";
import type { AppSnapshot } from "@/lib/dashboard/types";
import { dateRange } from "@/lib/dashboard/window";

/** Every number of The Ways of the Wise, read from views of the shape its project keeps. */
const TZ = "Asia/Kolkata";
let db: { dbUrl: string; stop: () => Promise<void> };
let collect: (from: string, to: string) => Promise<AppSnapshot>;

before(async () => {
  const { startTestDb } = (await import("../../scripts/test-db.mjs" as string)) as { startTestDb: () => Promise<typeof db> };
  db = await startTestDb();
  process.env.WAYSOFWISE_DATABASE_URL = db.dbUrl;
  const c = new pg.Client({ connectionString: db.dbUrl });
  await c.connect();
  await c.query(`create schema if not exists wonderapps_dashboard;
    create view wonderapps_dashboard.daily_totals as select * from (values
      (date '2026-12-15', 'plays', '', 4::numeric), (date '2026-12-22', 'plays', '', 7), (date '2026-12-28', 'plays', '', 2),
      (date '2026-12-20', 'signups', '', 1), (date '2026-12-23', 'signups', '', 2),
      (date '2026-12-23', 'episodes_started', 'whisker', 3), (date '2026-12-23', 'episodes_started', 'science', 1)) v(day, metric, series, value);
    create view wonderapps_dashboard.active_accounts as select d::date as day,
      case when d >= '2026-12-13' then 1 end as d1, case when d >= '2026-12-13' then 2 end as d7, case when d >= '2026-12-13' then 4 end as d30
      from generate_series(timestamp '2026-06-12', '2026-12-28', '1 day') d;
    create view wonderapps_dashboard.totals_now as select * from (values ('accounts', '', 8::numeric), ('plan', 'free', 8),
      ('watch_minutes', 'whisker', 30), ('watch_minutes', 'science', 12), ('site_errors_7d', '', 0)) v(metric, label, value);
    create view wonderapps_dashboard.weekly_retention as select date '2026-12-14' as cohort, 0 as week, 1 as active, 2 as size;
    create view wonderapps_dashboard.signup_steps as select * from (values (date '2026-12-23', 1, 'Signed up', 2::numeric), (date '2026-12-23', 2, 'Started an episode', 2),
      (date '2026-12-23', 3, 'Finished an episode', 1), (date '2026-12-23', 4, 'Came back another day', 1)) v(day, step, label, value);
    create view wonderapps_dashboard.left_out_check as select 'x'::text as table_name where false;`);
  await c.end();
  const { collectSnapshot } = await import("@/lib/dashboard/db");
  collect = (from, to) => collectSnapshot(waysofwise, dateRange(from, to, TZ));
});
after(() => db?.stop());

const stat = (s: AppSnapshot, id: string) => {
  const r = s.results[id];
  return r?.kind === "stat" ? [r.value, r.prev] : r;
};

test("every metric can be read, and days fall in the right window", async () => {
  const s = await collect("2026-12-22", "2026-12-28");
  assert.equal(s.status, "ok", JSON.stringify(Object.values(s.results).filter((r) => r.kind === "error")));
  assert.deepEqual(stat(s, "total-accounts"), [8, null]);
  assert.deepEqual(stat(s, "new-accounts"), [2, 1]);
  assert.deepEqual(stat(s, "plays"), [9, 4]);
  assert.deepEqual(stat(s, "watch-minutes"), [42, null]);
  assert.deepEqual(stat(s, "wau"), [2, 2]);
  assert.deepEqual(stat(s, "stickiness"), [25, 25]);
  assert.deepEqual(stat(s, "came-back"), [50, null]);
  const f = s.results["activation-funnel"];
  assert.deepEqual(f.kind === "funnel" && f.steps.map((x) => x.value), [2, 2, 1]);
});

test("what wasn't recorded is unknown, not zero", async () => {
  // The app sends no row for feedback here, and nothing was recorded before 13 December.
  assert.deepEqual(stat(await collect("2026-12-22", "2026-12-28"), "open-feedback"), [null, null]);
  const month = await collect("2026-11-01", "2026-11-30");
  assert.deepEqual([stat(month, "plays"), stat(month, "mau")], [[null, null], [null, null]]);
  assert.deepEqual(stat(await collect("2026-12-01", "2026-12-28"), "plays"), [13, null]);
  // A period that ends after the views' last day reads that last day.
  assert.deepEqual(stat(await collect("2026-12-24", "2026-12-30"), "mau"), [4, 4]);
});
