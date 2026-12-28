import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { beforeEach, test } from "node:test";
import type { Change } from "../../src/lib/releases/model";

/** What the portal does after it has answered the founder: here it is kept, so the test can wait for it. */
let later: Promise<unknown>[] = [];
const next = createRequire(import.meta.url)("next/server") as { after: unknown };
Object.defineProperty(next, "after", { configurable: true, value: (f: () => Promise<unknown>) => void later.push(f()) });

type Rel = { id: number; app: string; data: Change; version: number; created_at: string; updated_at: string };
let releases: Rel[] = [];
let live = "b"; // the version on the live address
let answers = true; // does the live site open?
const sha = (c: string) => c.repeat(40);
const at = "2026-12-26T00:00:00Z";
const calls: string[] = [];

globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const rpc = url.split("/rpc/")[1];
  if (rpc === "release_list") return Response.json([...releases].sort((a, b) => b.id - a.id));
  if (rpc === "release_get") return Response.json(releases.filter((r) => r.id === body.p_id));
  if (rpc === "release_save") {
    if (body.p_id === null) return Response.json(releases.push({ id: releases.length + 1, app: body.p_app, data: body.p_data, version: 1, created_at: at, updated_at: at }));
    const r = releases.find((x) => x.id === body.p_id && x.version === body.p_version);
    if (!r) return Response.json(null);
    Object.assign(r, { data: body.p_data, version: r.version + 1 });
    return Response.json(r.id);
  }
  if (rpc) return Response.json([]);
  if (url.includes("api.vercel.com")) {
    calls.push(`${init?.method} ${new URL(url).pathname}`);
    if (url.includes("/aliases/")) return Response.json({ deploymentId: `dpl_${live}` });
    if (url.includes("/v6/deployments")) return Response.json({ deployments: [{ uid: `dpl_${new URL(url).searchParams.get("sha")![0]}` }] });
    live = url.split("dpl_")[1][0];
    return Response.json({});
  }
  if (!answers) return new Response("", { status: 500 });
  return url.endsWith("/api/version") ? Response.json({ version: sha(live).slice(0, 12) }) : new Response("<h1>Home</h1>");
}) as typeof fetch;

const passed = { status: "passed" as const, at, ended: at };
const change = (c: string, release: number | undefined, state: Change["state"], over: Partial<Change> = {}): Rel => ({ id: releases.length + 1, app: "hub", version: 1, created_at: at, updated_at: at, data: { kind: "change", title: c, release, data: "none", state, sha: sha(c), prs: [{ n: releases.length + 1, title: c }], tickets: [], fixes: [], reasons: [], check: "", stages: release ? { golive: passed } : {}, settings: { tests: false, holds: false, live: true }, log: [], ...over } });
const of = (id: number) => releases.find((r) => r.id === id)!.data;

beforeEach(() => {
  Object.assign(process.env, { PROGRESS_WRITE_KEY: "k", RELEASE_HOSTING_KEY: `team/prj/${"k".repeat(24)}`, TICKET_EMAIL_TO: "", DASHBOARD_ALLOWED_EMAILS: "" });
  [releases, later, live, answers] = [[], [], "b", true];
  releases.push(change("a", 1, "past"));
  releases.push(change("b", 2, "live"));
});

test("a rollback is live as soon as the site has switched, and the portal checks the live site itself", async () => {
  const { rollBack } = await import("../../src/lib/releases/service");
  const r = await rollBack("hub", 1, "", "x");
  assert.ok(r.ok);
  await Promise.all(later);
  assert.equal(live, "a");
  const c = of(r.id);
  assert.deepEqual([c.state, c.release, c.stages.golive?.status, c.stages.live?.status, c.stages.live?.suites?.[0].passed], ["live", 1, "passed", "passed", 2]);
  assert.deepEqual([of(1).state, of(2).state], ["past", "rolledback"]);
});

test("after a rollback the newer version can be put back as it was, and rolled back again", async () => {
  const { rollBack } = await import("../../src/lib/releases/service");
  assert.equal((await rollBack("hub", 2, "", "x")).ok, false, "nothing to put back before a rollback");
  await rollBack("hub", 1, "", "x");
  await Promise.all(later);
  releases[2].created_at = releases[2].data.liveAt!;
  calls.length = 0;
  const r = await rollBack("hub", 2, "", "x");
  assert.ok(r.ok);
  await Promise.all(later);
  assert.equal(live, "b");
  assert.ok(calls.some((c) => c.includes("/promote/")) && !calls.some((c) => c.includes("/rollback/")), "forward again is a promotion");
  assert.deepEqual([of(r.id).title, of(r.id).state, of(r.id).release, of(r.id).stages.live?.status], ["Forward to v2 from v1", "live", 2, "passed"]);
  assert.deepEqual([of(1).state, of(2).state, of(3).state], ["past", "past", "past"]);
  const again = await rollBack("hub", 1, "", "x");
  assert.ok(again.ok);
  await Promise.all(later);
  assert.deepEqual([live, of(2).state], ["a", "rolledback"]);
});

test("once another release is live, the rolled-back version can't be put back over it", async () => {
  const { rollBack } = await import("../../src/lib/releases/service");
  await rollBack("hub", 1, "", "x");
  await Promise.all(later);
  releases.push(change("c", 3, "live", { liveAt: "2100-01-01T00:00:00Z" }));
  assert.equal((await rollBack("hub", 2, "", "x")).ok, false);
});

test("an approval puts the version live at once, whatever the tests beside it do", async () => {
  const { answer } = await import("../../src/lib/releases/service");
  releases.push(change("c", undefined, "held", { stages: { golive: { status: "waiting", at } } }));
  assert.deepEqual(await answer(3, "approved", "", "x"), { ok: true });
  await Promise.all(later);
  assert.equal(live, "c");
  assert.deepEqual([of(3).state, of(3).release, of(3).stages.live?.status, of(2).state], ["live", 3, "passed", "past"]);
});

test("the portal's check says what is wrong with the live site", async () => {
  const { probe } = await import("../../src/lib/releases/hosting");
  answers = false;
  const s = await probe("hub", sha("b"), 1);
  assert.deepEqual([s.passed, s.failed], [0, 2]);
  answers = true;
  assert.deepEqual((await probe("hub", sha("a"), 1)).problems, [{ title: "The live site shows the right version", error: "It shows bbbbbbbbbbbb." }]);
});

test("a live check overtaken by a newer version tells nobody it failed", async () => {
  const { handleReport: report } = await import("../../src/lib/releases/service");
  releases[1].data.stages.live = { status: "running", at };
  const failed = { action: "stage" as const, id: 2, stage: "live" as const, status: "failed" as const, suites: [{ name: "Checks", passed: 1, failed: 1, flaky: 0, notRun: 0, problems: [] }] };
  releases.push(change("c", undefined, "running"));
  live = "c";
  const r = await report("hub", failed);
  assert.equal((r.body as { overtaken?: boolean }).overtaken, true);
  assert.equal(of(2).stages.live, undefined);
  // The same failure while the site still shows its own version is a real one.
  live = "b";
  assert.equal(((await report("hub", failed)).body as { overtaken?: boolean }).overtaken, undefined);
  assert.equal(of(2).stages.live?.status, "failed");
  // So is a version nobody released.
  live = "d";
  assert.equal(((await report("hub", failed)).body as { overtaken?: boolean }).overtaken, undefined);
});

test("a merge that hosting builds nothing for never counts as a release that didn't start", async () => {
  const { handleReport: report, watchAll } = await import("../../src/lib/releases/service");
  for (const [n, unbuilt] of [[3, true], [4, undefined]] as const) {
    releases.push(change("c", undefined, "proposed", { prs: [{ n, title: "x" }] }));
    await report("hub", { action: "merged", sha: sha("c"), prs: [{ n, title: "x" }], unbuilt });
  }
  await watchAll(new Date(Date.now() + 40 * 60_000));
  assert.deepEqual([of(3).state, of(4).state], ["proposed", "failed"]);
});
