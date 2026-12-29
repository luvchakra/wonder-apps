import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { askForSkillUpCount } from "../../src/lib/dashboard/fresh-count";
import { collectAndStore } from "../../src/lib/dashboard/store";
import type { AppDashboard, AppSnapshot } from "../../src/lib/dashboard/types";

/** Refresh has WonderWorks count Skill Up first, then reads it. A count that fails costs nothing but the message. */

const KEY = "k".repeat(64);
const NEW_KEY = "n".repeat(64);
const real = console.warn;
let logged: string[];
beforeEach(() => {
  logged = [];
  console.warn = (...a: unknown[]) => void logged.push(a.join(" "));
});
afterEach(() => {
  console.warn = real;
  assert.ok(!logged.some((l) => l.includes(KEY) || l.includes(NEW_KEY)), "a key was logged");
});

type Call = { url: string; init: RequestInit };
function fake(answers: (Response | Error)[], keys: (string | null)[] = [KEY]) {
  const calls: Call[] = [];
  const read = async () => {
    const k = keys.length > 1 ? keys.shift()! : keys[0];
    return k == null ? "not_recorded" : [{ key: k }];
  };
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const a = answers.shift()!;
    if (a instanceof Error) throw a;
    return a;
  }) as unknown as typeof fetch;
  return { calls, read, send };
}
const bearer = (c: Call) => (c.init.headers as Record<string, string>).authorization;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test("asks WonderWorks once, with the key in the header only, and follows no redirect", async () => {
  const f = fake([json(200, { ok: true, updated_at: "2026-12-29T10:19:00Z" })]);
  assert.equal(await askForSkillUpCount(f), "counted");
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, "https://works.wonderapps.biz/api/skill-up/totals");
  assert.equal(f.calls[0].init.method, "POST");
  assert.equal(f.calls[0].init.redirect, "error");
  assert.equal(f.calls[0].init.body, undefined);
  assert.equal(bearer(f.calls[0]), `Bearer ${KEY}`);
});

test("a refused key is read again and tried once more, not for ever", async () => {
  const ok = fake([json(401, { ok: false }), json(200, { ok: true })], [KEY, NEW_KEY]);
  assert.equal(await askForSkillUpCount(ok), "counted");
  assert.deepEqual(ok.calls.map(bearer), [`Bearer ${KEY}`, `Bearer ${NEW_KEY}`]);
  const no = fake([json(401, { ok: false }), json(401, { ok: false })]);
  assert.equal(await askForSkillUpCount(no), "failed");
  assert.equal(no.calls.length, 2);
});

test("anything but a count is a failure, said without the key", async () => {
  for (const a of [json(500, { ok: false }), json(503, { ok: false }), new Response("<html>", { status: 200 }), new Error(`refused ${KEY}`)])
    assert.equal(await askForSkillUpCount(fake([a])), "failed");
  const none = fake([], [null]);
  assert.equal(await askForSkillUpCount(none), "failed");
  assert.equal(none.calls.length, 0);
  assert.equal(await askForSkillUpCount({ read: async () => "not_connected" }), "off");
});

test("a silent WonderWorks is given up on", async () => {
  // AbortSignal.timeout doesn't keep the process alive by itself.
  const alive = setTimeout(() => {}, 5_000);
  const send = ((_: string, init: RequestInit) => new Promise((_, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason)))) as unknown as typeof fetch;
  assert.equal(await askForSkillUpCount({ read: fake([]).read, send, waitMs: 50 }), "failed");
  clearTimeout(alive);
  assert.match(logged.join(), /took too long/);
});

test("WonderWorks is read after its count, however that ended; the other products don't wait", async () => {
  delete process.env.PROGRESS_WRITE_KEY; // nothing is stored
  const quiet = console.error;
  console.error = () => {};
  for (const end of ["ok", "failed"]) {
    const order: string[] = [];
    const count = new Promise((yes, no) => setTimeout(() => (order.push("count"), end === "ok" ? yes(1) : no(new Error("no"))), 60));
    const collect = async (app: AppDashboard): Promise<AppSnapshot> => (order.push(app.slug), { slug: app.slug, status: "ok", results: {}, fetchedAt: new Date().toISOString() });
    const r = await collectAndStore(["7d"], { collect, first: { wonderworks: count } });
    assert.deepEqual(order.slice(-2), ["count", "wonderworks"]);
    assert.ok(order.length > 3);
    assert.ok(r.products.every((p) => p.status === "ok"));
  }
  console.error = quiet;
});
