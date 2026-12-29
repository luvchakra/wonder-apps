import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { byLink, bySource, fromActivity, memberRows, since, sum, type MemberRow } from "@/lib/marketing/members";

/** From an app's read-only view to the New members page, through a throwaway database that plays both parts. */
const row = (o: Partial<MemberRow> = {}): MemberRow => ({ day: "2026-12-28", source: "youtube", medium: "video", campaign: "ww-p1", landing: "/", members: 1, ...o });

test("tags that aren't plain names are dropped, and the member still counts", () => {
  const l = memberRows([{ ...row(), campaign: "someone@example.com", medium: "A b", landing: "/x?id=1", source: "myspace" }]);
  assert.deepEqual(l, [row({ campaign: "", medium: "", landing: "", source: "other" })]);
  assert.equal(memberRows([{ ...row(), members: "many" }]), null);
  assert.equal(memberRows("nothing"), null);
});

test("sums per source and link; not known comes last and never starts the record", () => {
  const l = [row({ members: 2 }), row({ source: "unknown", campaign: "", medium: "", day: "2026-01-01", members: 9 }), row({ source: "google", campaign: "", medium: "", day: "2026-12-29" })];
  assert.deepEqual(bySource(l).map((x) => [x.source, x.value]), [["youtube", 2], ["google", 1], ["unknown", 9]]);
  assert.deepEqual(byLink(l), [{ source: "youtube", medium: "video", campaign: "ww-p1", value: 2 }]);
  assert.equal(since(l), "2026-12-28");
  assert.equal(sum(l), 12);
});

test("an activity gets only members of its own app and platform; no reading is not zero", () => {
  const all = [{ app: "wonderworks" as const, rows: [row({ members: 3 }), row({ source: "email" })], at: "", okAt: "x", problem: null }];
  assert.equal(fromActivity(all, { app: "wonderworks", platform: "youtube", id: "ww-p1" }), 3);
  assert.equal(fromActivity(all, { app: "wonderhome", platform: "youtube", id: "ww-p1" }), null);
});

let db: { url: string; dbUrl: string; writeKey: string; stop: () => Promise<void> };
before(async () => {
  const { startTestDb } = (await import("../../scripts/test-db.mjs" as string)) as { startTestDb: () => Promise<typeof db> };
  db = await startTestDb();
  Object.assign(process.env, { WONDERAPPS_SUPABASE_URL: db.url, WONDERAPPS_SUPABASE_PUBLISHABLE_KEY: "test", PROGRESS_WRITE_KEY: db.writeKey, WONDERWORKS_DATABASE_URL: db.dbUrl });
});
after(() => db?.stop());

test("collecting stores totals, says why there are none, and keeps the last good list", async () => {
  const { collectMembers, readMembers } = await import("@/lib/marketing/members-store");
  const works = async () => (await readMembers()).find((x) => x.app === "wonderworks");
  assert.deepEqual(await collectMembers(), { read: 0, failed: 0 });
  assert.equal((await works())?.problem, "not_recorded");
  assert.equal((await readMembers()).find((x) => x.app === "waysofwise")?.problem, "not_connected");

  const c = new pg.Client({ connectionString: db.dbUrl });
  await c.connect();
  try {
    await c.query(`create schema if not exists wonderapps_dashboard`);
    await c.query(`create view wonderapps_dashboard.new_members_by_source as select date '2026-12-28' as day, 'youtube'::text as source, 'video'::text as medium, 'ww-p1'::text as campaign, '/'::text as landing, 2::bigint as members`);
    assert.deepEqual(await collectMembers(), { read: 1, failed: 0 });
    assert.deepEqual((await works())?.rows, [row({ members: 2 })]);
    await c.query(`create or replace view wonderapps_dashboard.new_members_by_source as select date '2026-12-28' as day, 'youtube'::text as source, 'video'::text as medium, 'ww-p1'::text as campaign, '/'::text as landing, (1 / (select 0))::bigint as members`);
    assert.deepEqual(await collectMembers(), { read: 0, failed: 1 });
    const w = await works();
    assert.match(w!.problem!, /zero/);
    assert.equal(sum(w!.rows), 2);
    assert.ok(w!.okAt);
  } finally {
    await c.end();
  }
});
