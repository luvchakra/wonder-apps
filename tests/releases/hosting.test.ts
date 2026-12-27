import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, handOver, liveVersion, promote, switchTo, type Hosting } from "../../src/lib/releases/hosting";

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

test("an app's own key is kept only when it opens that app's project and nothing else", async () => {
  Object.assign(process.env, { PROGRESS_WRITE_KEY: "k", CONNECTIONS_KEY_SECRET: "s".repeat(40) });
  const key = "vcp_".padEnd(40, "a");
  const answers = (self: () => Response, alias = () => Response.json({ projectId: "prj_home" }), broken = false) => {
    const saved: Record<string, unknown>[] = [];
    globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(input);
      if (pathname === "/v4/aliases/home.wonderapps.biz") return alias();
      // The real one answers 400 to any key when a team is named.
      if (pathname === "/v5/user/tokens/current") return searchParams.has("teamId") ? Response.json({}, { status: 400 }) : self();
      if (broken) return Response.json({}, { status: 500 });
      assert.match(pathname, /release_key_set$/);
      saved.push(JSON.parse(String(init?.body)));
      return Response.json(null);
    }) as typeof fetch;
    return saved;
  };
  const limited = () => Response.json({ token: { scope: "project-only", projectId: "prj_home" } });

  let saved = answers(limited);
  assert.deepEqual(await handOver("home", "team_1", key), { ok: true });
  assert.equal(saved[0].p_project, "prj_home");
  assert.ok(!JSON.stringify(saved).includes(key), "only the sealed key is stored");
  saved = answers(() => Response.json({}, { status: 403 }));
  assert.equal((await handOver("home", "team_1", key)).ok, true);

  for (const [self, alias] of [
    [() => Response.json({ token: { scopes: [] } })],
    [() => Response.json({ token: { projectId: "prj_other" } })],
    [limited, () => Response.json({}, { status: 404 })],
  ] as [() => Response, (() => Response)?][]) {
    saved = answers(self, alias);
    assert.equal((await handOver("home", "team_1", key)).ok, false);
    assert.equal(saved.length, 0);
  }
  saved = answers(() => Response.json({}, { status: 500 }));
  assert.match(JSON.stringify(await handOver("home", "team_1", key)), /The check failed/);
  assert.equal(saved.length, 0);
  answers(limited, undefined, true);
  assert.match(JSON.stringify(await handOver("home", "team_1", key)), /saving it failed/);
});

test("each app is asked for its version at its own address", async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => (asked.push(url), Response.json({ version: "7815795997f2" }))) as typeof fetch;
  assert.equal(await liveVersion("id"), "7815795997f2");
  await liveVersion("home");
  assert.deepEqual(asked, ["https://id.wonderapps.biz/.well-known/version.json", "https://home.wonderapps.biz/api/version"]);
});

test("a pasted key limited to one project is taken, though it may not list teams", async () => {
  Object.assign(process.env, { PROGRESS_WRITE_KEY: "k", CONNECTIONS_KEY_SECRET: "s".repeat(40) });
  let saved: Record<string, unknown> | undefined;
  globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(input);
    if (pathname === "/v2/teams") return Response.json({}, { status: 403 });
    if (pathname.startsWith("/v4/aliases/")) return Response.json({ projectId: "prj_home" });
    saved = JSON.parse(String(init?.body));
    return Response.json(null);
  }) as typeof fetch;
  assert.deepEqual(await connect("home", "vcp_".padEnd(40, "a"), "x"), { ok: true });
  assert.equal(saved?.p_project, "prj_home");
});

test("a key that ran out says so", async () => {
  globalThis.fetch = (async () => Response.json({}, { status: 403 })) as typeof fetch;
  await assert.rejects(switchTo(h, "old"), /run out/);
});
