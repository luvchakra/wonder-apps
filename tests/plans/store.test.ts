import assert from "node:assert/strict";
import { test } from "node:test";
import { importRecords, readPlans, saveEdit } from "../../src/lib/plans/store";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

async function withFetch<T>(script: Parameters<typeof scriptedFetch>[0], fn: () => Promise<T>) {
  const s = scriptedFetch(script);
  const orig = globalThis.fetch;
  globalThis.fetch = s.f;
  try {
    return { ...(await captureLogs(fn)), calls: s.calls };
  } finally {
    globalThis.fetch = orig;
  }
}
const row = (over: object) => ({ collection: "log", id: "l1", data: { at: "2026-12-22", text: "SECRET-TEXT" }, version: 1, updated_at: "2026-12-22T00:00:00Z", updated_by: "a@example.invalid", ...over });
const edit = { collection: "tasks" as const, id: "t1", version: 2, patch: { status: "done" as const } };

test("without the write key nothing is read or written", async () => {
  process.env.PROGRESS_WRITE_KEY = "";
  const { result, calls } = await withFetch([], async () => [(await readPlans()).state, (await saveEdit(edit, "a@example.invalid")).ok]);
  assert.deepEqual(result, ["no_key", false]);
  assert.equal(calls.length, 0);
});

test("reading: a record with the wrong shape is counted, not shown, and contents are never logged", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const { result, logs } = await withFetch([json(200, [row({}), row({ id: "l2", data: { text: "SECRET-TEXT" } }), row({ collection: "toString" })])], readPlans);
  assert.equal(result!.state, "ok");
  assert.equal(result!.plans.log.length, 1);
  assert.equal(result!.unreadable, 2);
  assert.ok(!logs.includes("SECRET-TEXT"));
});

test("reading: an empty store, a missing migration and a failure are told apart", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  assert.equal((await withFetch([json(200, [])], readPlans)).result!.state, "empty");
  assert.equal((await withFetch([json(404, { code: "PGRST202", message: "no function" })], readPlans)).result!.state, "not_set_up");
  assert.equal((await withFetch([json(500, { message: "SECRET-TEXT" })], readPlans)).result!.state, "error");
});

test("saving sends the base version and the actor; a stale version is a conflict", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const ok = await withFetch([json(200, 3)], () => saveEdit(edit, "a@example.invalid"));
  assert.deepEqual(ok.result, { ok: true, version: 3 });
  const sent = JSON.parse(ok.calls[0].body!);
  assert.equal(sent.p_version, 2);
  assert.equal(sent.p_actor, "a@example.invalid");
  const stale = (await withFetch([json(200, null)], () => saveEdit(edit, "a@example.invalid"))).result!;
  assert.ok(!stale.ok && stale.status === 409);
});

test("a failed import says so and logs none of it", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const { result, logs } = await withFetch([json(500, { message: "SECRET-TEXT" })], () => importRecords([{ collection: "log", id: "l1", data: { text: "SECRET-TEXT" } }], "a@example.invalid"));
  assert.equal(result!.ok, false);
  assert.ok(!logs.includes("SECRET-TEXT"));
});
