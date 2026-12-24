import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { isStale } from "../../src/lib/dashboard/freshness";

/**
 * Migration 0011 against a throwaway database: a failed collection never replaces numbers that
 * were read, a later tracker reading replaces the same day's, and a backfill never does.
 */

type Db = { url: string; writeKey: string; stop: () => Promise<void> };
let db: Db;
before(async () => {
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  db = await startTestDb();
});
after(async () => {
  await db?.stop();
});

const rpc = async (fn: string, body: Record<string, unknown>, key = db.writeKey) => {
  const res = await fetch(`${db.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ write_key: key, ...body }) });
  return { status: res.status, body: JSON.parse((await res.text()) || "null") };
};
const row = (day: string, status: string, value: number | null, hour = "03") => ({
  product_slug: "wonderark",
  period: "7d",
  captured_on: day,
  window: { start: `${day}T00:00:00Z`, end: `${day}T23:59:00Z`, prev_start: `${day}T00:00:00Z`, tz: "Asia/Kolkata", days: 7 },
  status,
  note: status === "unreachable" ? "timed out" : null,
  results: value === null ? {} : { users: { id: "users", kind: "stat", value } },
  fetched_at: `${day}T${hour}:00:00Z`,
});
const store = (...rows: ReturnType<typeof row>[]) => rpc("record_dashboard_snapshot", { payload: { rows } });
const latest = async () => (await rpc("dashboard_snapshots_latest", {})).body[0];

test("a product that can't be reached keeps its last numbers, and says when it failed", async () => {
  await store(row("2026-01-01", "unreachable", null));
  assert.equal((await latest()).status, "unreachable"); // never read: nothing older to show

  await store(row("2026-01-02", "ok", 5));
  assert.equal((await store(row("2026-01-02", "unreachable", null, "07"))).body, 1);
  let r = await latest();
  assert.deepEqual([r.status, r.results.users.value, r.failed_note], ["ok", 5, "timed out"]);
  assert.match(r.failed_at, /^2026-01-02T07/);

  await store(row("2026-01-03", "unreachable", null));
  r = await latest();
  assert.deepEqual([r.captured_on, r.results.users.value], ["2026-01-02", 5]);
  assert.match(r.failed_at, /^2026-01-03T03/);

  await store(row("2026-01-03", "ok", 6, "11"));
  r = await latest();
  assert.deepEqual([r.captured_on, r.results.users.value, r.failed_at], ["2026-01-03", 6, null]);
});

test("a later tracker reading replaces the same day's; a backfill never does", async () => {
  const snap = (source: string, done: number, ids: string[]) => ({
    payload: { product_slug: "wonderark", captured_on: "2026-01-05", source, rows: ids.map((id) => ({ id, name: id, total: 9, done, partial: 0, notStarted: 9 - done, setAside: 0, status: "x" })) },
  });
  const read = async () =>
    (await (await fetch(`${db.url}/rest/v1/progress_snapshots?select=done,progress_snapshot_rows(row_id)&product_slug=eq.wonderark&captured_on=eq.2026-01-05`)).json())[0];
  await rpc("record_progress_snapshot", snap("live", 1, ["a", "b"]));
  await rpc("record_progress_snapshot", snap("live", 4, ["a"]));
  assert.deepEqual(await read(), { done: 4, progress_snapshot_rows: [{ row_id: "a" }] });
  assert.equal((await rpc("record_progress_snapshot", snap("backfill", 9, ["a"]))).body, null);
  assert.equal((await read()).done, 4);
});

test("progress files are stored, replaced and shortened, and only with the key", async () => {
  const doc = { p_source: "repo/docs/P.md", p_product: "wonderark" };
  await rpc("record_progress_document", { ...doc, p_body: "first" });
  await rpc("record_progress_document", { ...doc, p_body: "second" });
  assert.equal((await rpc("progress_documents", { p_product: "wonderark" })).body[0].body, "second");
  assert.equal((await rpc("progress_documents", { p_product: "wonderark", p_head: 3 })).body[0].body, "sec");
  for (const [fn, body] of [["progress_documents", { p_product: "wonderark" }], ["record_progress_document", { ...doc, p_body: "x" }], ["dashboard_snapshots_latest", {}]] as const)
    assert.notEqual((await rpc(fn, body, "wrong")).status, 200, fn);
});

test("numbers count as old after a failed attempt or a day without a reading", () => {
  const now = Date.parse("2026-01-02T12:00:00Z");
  assert.equal(isStale({ status: "ok", fetchedAt: "2026-01-02T08:00:00Z" }, now), false);
  assert.equal(isStale({ status: "ok", fetchedAt: "2026-01-02T08:00:00Z", failed: { at: "2026-01-02T11:00:00Z", note: null } }, now), true);
  assert.equal(isStale({ status: "partial", fetchedAt: "2026-01-01T08:00:00Z" }, now), true);
});
