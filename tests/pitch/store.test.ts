import assert from "node:assert/strict";
import { test } from "node:test";
import { change } from "../../src/lib/pitch/schema";
import { readPitch, savePitch } from "../../src/lib/pitch/store";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";
import { samplePack } from "./sample";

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
const row = (over: object = {}) => ({ id: "sample", data: samplePack(), version: 3, updated_at: "2026-12-24T00:00:00Z", ...over });
const who = "a@example.invalid";

test("without the write key nothing is read or written", async () => {
  process.env.PROGRESS_WRITE_KEY = "";
  const { result, calls } = await withFetch([], async () => [(await readPitch()).state, (await savePitch({ action: "ready", id: "sample", version: 3, ready: true }, who)).ok]);
  assert.deepEqual(result, ["no_key", false]);
  assert.equal(calls.length, 0);
});

test("reading: the shared details are kept apart, a wrong shape is counted, and contents are never logged", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const { result, logs } = await withFetch([json(200, [row(), row({ id: "bad", data: { name: "SECRET-TEXT" } }), row({ id: "company", data: { founder: "SECRET-TEXT" }, version: 2 })])], readPitch);
  assert.equal(result!.state, "ok");
  assert.deepEqual(result!.packs.map((p) => p.id), ["sample"]);
  assert.deepEqual([result!.company.founder, result!.company.version, result!.unreadable], ["SECRET-TEXT", 2, 1]);
  assert.doesNotMatch(JSON.stringify(logs), /SECRET-TEXT/);
});

test("a deck on hold can't be marked ready", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const { result, calls } = await withFetch([json(200, [row({ data: samplePack({ hold: "Wait" }) })])], () => savePitch({ action: "ready", id: "sample", version: 3, ready: true }, who));
  assert.equal(result!.ok, false);
  assert.equal(calls.length, 1);
});

test("a data-room change made from an old page is refused, and a current one is saved", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const edit = { action: "room", id: "sample", version: 3, item: "cap", status: "ready" } as const;
  const old = await withFetch([json(200, [row({ version: 4 })])], () => savePitch(edit, who));
  assert.deepEqual([old.result!.ok, old.calls.length], [false, 1]);
  const now = await withFetch([json(200, [row()]), json(200, 4)], () => savePitch(edit, who));
  assert.deepEqual(now.result, { ok: true, version: 4 });
});

test("the page can change answers, statuses and company details, and nothing else", () => {
  const answers = { raise: "₹1 crore", instrument: "", runway: "" };
  assert.ok(change.safeParse({ action: "answers", id: "sample", version: 1, answers }).success);
  for (const bad of [
    { action: "answers", id: "sample", version: 1, answers: { ...answers, hold: "" } },
    { action: "answers", id: "sample", version: 1, answers, hold: "" },
    { action: "ready", id: "../x", version: 1, ready: true },
    { action: "room", id: "sample", version: 1, item: "cap", status: "sent" },
    { action: "slides", id: "sample", version: 1 },
  ]) assert.ok(!change.safeParse(bad).success, JSON.stringify(bad));
});
