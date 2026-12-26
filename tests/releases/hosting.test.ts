import assert from "node:assert/strict";
import { test } from "node:test";
import { promote, switchTo, type Hosting } from "../../src/lib/releases/hosting";

const h: Hosting = { app: "home", key: "SECRET", project: "prj_1", team: "team_1" };
/** A hosting service with two versions, where only `ready` can be switched to directly. */
function service(state: { live: string; ready?: string }) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: URL, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(input);
    assert.equal(searchParams.get("teamId"), "team_1");
    if (init?.method === "POST") calls.push(pathname);
    if (pathname.startsWith("/v4/aliases/")) return Response.json({ deploymentId: state.live });
    if (pathname === "/v6/deployments") return Response.json({ deployments: searchParams.get("sha") === "old" ? [{ uid: "dpl_old" }] : [] });
    if (pathname === "/v9/projects/prj_1") return Response.json({ name: "p" });
    if (pathname === "/v13/deployments/dpl_new") return Response.json({ readyState: "READY" });
    if (pathname === "/v13/deployments") return Response.json({ id: "dpl_new" });
    const uid = pathname.split("/").at(-1)!;
    if (pathname.includes("/rollback/") && uid !== state.ready) return Response.json({}, { status: 402 });
    state.live = uid;
    return Response.json({}, { status: 201 });
  }) as typeof fetch;
  return calls;
}

test("the version before this one is switched back without building", async () => {
  const calls = service({ live: "dpl_now", ready: "dpl_old" });
  assert.deepEqual(await switchTo(h, "old"), { ok: true, instant: true });
  assert.deepEqual(calls, ["/v1/projects/prj_1/rollback/dpl_old"]);
});

test("an older version is built again, then put live", async () => {
  const calls = service({ live: "dpl_now" });
  assert.deepEqual(await switchTo(h, "old"), { ok: true, instant: false });
  assert.deepEqual(calls.slice(1), ["/v13/deployments", "/v10/projects/prj_1/promote/dpl_new"]);
});

test("a version that is gone changes nothing", async () => {
  const calls = service({ live: "dpl_now" });
  assert.equal((await switchTo(h, "gone")).ok, false);
  assert.equal(await promote(h, "gone"), false);
  assert.deepEqual(calls, []);
});

test("a web page in place of an answer is asked again, not taken as a refusal", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  service({ live: "dpl_now", ready: "dpl_old" });
  const real = globalThis.fetch;
  let pages = 0;
  globalThis.fetch = (async (input: URL, init?: RequestInit) => {
    if (init?.method !== "POST" || pages++) return real(input, init);
    setImmediate(() => t.mock.timers.tick(3000));
    return new Response("<!DOCTYPE html>", { status: 403, headers: { "content-type": "text/html" } });
  }) as typeof fetch;
  assert.deepEqual(await switchTo(h, "old"), { ok: true, instant: true });
  assert.equal(pages, 2);
});
