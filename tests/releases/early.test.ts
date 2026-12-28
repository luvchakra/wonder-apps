import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

/** scripts/release.mjs against stand-ins for the portal, GitHub and the live site. */
const sha = "b".repeat(40);
type World = { statuses?: [string, string][]; goesLiveAfter?: number; portal?: Record<string, object>; env?: Record<string, string>; mergedAt?: string; checks?: object };

async function run(command: string, { statuses = [], goesLiveAfter = Infinity, portal = {}, env = {}, mergedAt = "2026-01-01T00:00:00Z", checks }: World) {
  const seen: string[] = [];
  let asked = 0;
  let looked = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const json = body ? JSON.parse(body) : {};
      const reply = (o: object) => res.end(JSON.stringify(o));
      if (req.url === "/portal") {
        seen.push([json.action, json.stage, json.status].filter(Boolean).join(" "));
        return reply(portal[json.action] ?? {});
      }
      if (req.url === "/live/api/version") seen.push("live address");
      if (req.url === "/live/api/version") return reply({ version: (asked++ >= goesLiveAfter ? "b" : "a").repeat(12) });
      if (req.url!.endsWith("/status")) {
        const [state, description] = statuses[Math.min(looked++, statuses.length - 1)];
        return reply({ statuses: [{ context: "Vercel", state, description }] });
      }
      const started = /workflows\/([\w-]+)\.yml\/dispatches/.exec(req.url!)?.[1];
      if (started) seen.push(`starts ${started} ${json.inputs.sha[0]}`);
      if (req.url!.endsWith("/commits/main")) return reply({ sha: "c".repeat(40), commit: { committer: { date: mergedAt } } });
      if (req.url!.includes("/pulls?state=open")) return reply([{ number: 3, draft: false, head: { sha, repo: { full_name: "o/r" } } }, { number: 4, draft: true, head: { sha, repo: { full_name: "o/r" } } }, { number: 5, draft: false, head: { sha, repo: { full_name: "x/r" } } }]);
      if (req.url!.includes("/workflows/ci.yml/runs")) return reply({ workflow_runs: checks ? [{ id: 9, created_at: new Date().toISOString(), html_url: "https://github.com/o/r/actions/runs/9", ...checks }] : [] });
      if (req.url!.endsWith("/runs/9/rerun")) seen.push("runs the checks again");
      if (req.url!.endsWith("/pulls")) return reply([{ number: 3, title: "A change" }] as object);
      if (req.url!.includes("/statuses/")) seen.push(`gate ${json.state}`);
      return reply({ value: "token" });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const result = await new Promise<{ code: number; out: string }>((done) =>
    execFile(process.execPath, ["scripts/release.mjs", ...command.split(" ")], { env: { PATH: process.env.PATH, NODE_ENV: "test", POLL_SECONDS: "0.05", VERCEL_CONFIG: "none.json", /* not what this repository changed last */ RELEASE_PORTAL: `${at}/portal`, LIVE_URL: `${at}/live`, GITHUB_API_URL: at, GITHUB_REPOSITORY: "o/r", GITHUB_TOKEN: "t", ACTIONS_ID_TOKEN_REQUEST_URL: `${at}/id?a=1`, ACTIONS_ID_TOKEN_REQUEST_TOKEN: "t", RELEASE_SHA: sha, CHANGE_ID: "7", ...env } }, (e, stdout, stderr) => done({ code: e ? 1 : 0, out: stdout + stderr })),
  );
  server.close();
  return { ...result, seen };
}

const building: [string, string] = ["pending", "Vercel is deploying your app"];

test("the gate is open before the build is done: the release waits for it and nothing else is asked", async () => {
  const r = await run("await-live", { statuses: [building, building, building, ["success", "Deployment has completed"]], goesLiveAfter: 1 });
  assert.deepEqual([r.code, r.seen], [0, ["live address", "live address"]], r.out); // not asked once while it was being built
});

test("a build that shows no status still ends when the live address switches", async () => {
  const r = await run("await-live", { statuses: [building], goesLiveAfter: 0 });
  assert.deepEqual([r.code, r.seen], [0, ["live address"]], r.out);
});

test("a build that fails stops the release", async () => {
  const r = await run("await-live", { statuses: [["failure", "Deployment has failed"]] });
  assert.equal(r.code, 1);
  assert.deepEqual(r.seen, ["stage candidate failed", "gate failure"]);
  assert.match(r.out, /REPORTED=true/);
});

test("a build dropped for a newer one is no failure", async () => {
  const r = await run("await-live", { statuses: [["error", "Deployment was canceled"]] });
  assert.deepEqual([r.code, r.seen], [0, []]);
  assert.match(r.out, /GO=false/);
});

test("hosting's own rule found nothing to build after the release had started: the portal takes it back", async () => {
  const r = await run("await-live", { statuses: [["success", "Canceled by Ignored Build Step"]], portal: { merged: { started: false } } });
  assert.deepEqual([r.code, r.seen], [0, ["merged"]], r.out);
  assert.match(r.out, /GO=false/);
});

test("a release that starts at the merge leaves versions whose tests come first to the built signal", async () => {
  const early = await run("open", { portal: { base: { holds: true } }, env: { EARLY: "true" } });
  assert.deepEqual(early.seen, ["base", "starts release-start b"]);
  assert.match(early.out, /SKIP=true/);
  const built = await run("built", { portal: { merged: { started: false, holds: true } }, env: { CANDIDATE_URL: "https://x.example" } });
  assert.match(built.out, /START_URL=https:\/\/x\.example\nSTART=true/);
});

test("the built signal starts a release only when the merge didn't", async () => {
  assert.doesNotMatch((await run("built", { portal: { merged: { started: true, holds: false } } })).out, /START=true/);
  assert.match((await run("built", { portal: { merged: { started: false, holds: false } }, env: { WAIT_SECONDS: "5" } })).out, /START=true/);
  assert.match((await run("built", { portal: { merged: { started: false, approved: true, holds: false } } })).out, /START=true/);
});

test("a merge nothing has started is started by the next look, once it is ten minutes old", async () => {
  const next = { approved: [], beside: [] };
  assert.deepEqual((await run("next", { portal: { next, merged: { started: false, holds: false } } })).seen, ["next", "merged", "starts release-start c"]);
  assert.deepEqual((await run("next", { portal: { next, merged: { started: true } } })).seen, ["next", "merged"]);
  assert.deepEqual((await run("next", { portal: { next, merged: { started: false, unbuilt: true } } })).seen, ["next", "merged"]);
  assert.deepEqual((await run("next", { portal: { next }, mergedAt: new Date().toISOString() })).seen, ["next"]);
  assert.match((await run("merged", { portal: { merged: { started: false, holds: false } } })).out, /START=true/);
});

test("checks that hung run once more, and the second time the portal is told", async () => {
  const next = async (checks: object) => (await run("next", { portal: { next: { approved: [], beside: [] }, merged: { started: true } }, checks })).seen.slice(0, -2);
  assert.deepEqual(await next({ conclusion: "cancelled", run_attempt: 1 }), ["runs the checks again"]);
  assert.deepEqual(await next({ conclusion: "cancelled", run_attempt: 2 }), ["stuck"]);
  assert.deepEqual(await next({ conclusion: "failure", run_attempt: 1 }), [], "a real failure is for whoever wrote it");
  assert.deepEqual(await next({ conclusion: null, run_attempt: 1 }), [], "still running");
  assert.deepEqual(await next({ conclusion: "cancelled", run_attempt: 1, created_at: "2026-01-01T00:00:00Z" }), [], "forgotten long ago");
});

test("tests nobody started beside a live version are started by the next look", async () => {
  const r = await run("next", { portal: { next: { approved: [], beside: [sha] }, merged: { started: true } } });
  assert.ok(r.seen.includes("starts release-tests b"), r.out);
});
