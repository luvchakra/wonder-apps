import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { backupProblem } from "@/lib/dashboard/backup";

const realFetch = globalThis.fetch;
const now = Date.parse("2026-12-24T02:40:00Z");
const answer = (body: unknown, status = 200) => {
  globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
};
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("a backup from last night is fine", async () => {
  answer({ workflow_runs: [{ created_at: "2026-12-23T20:19:00Z" }] });
  assert.equal(await backupProblem(now), null);
});

test("one failed or missed night is reported", async () => {
  answer({ workflow_runs: [{ created_at: "2026-12-22T20:19:00Z" }] });
  assert.match((await backupProblem(now)) ?? "", /last good copy is 30 hours old/);
});

test("no success at all is reported", async () => {
  answer({ workflow_runs: [] });
  assert.match((await backupProblem(now)) ?? "", /no backup has ever succeeded/);
});

test("an answer that can't be read is reported, never taken as fine", async () => {
  answer({ message: "rate limited" }, 403);
  assert.match((await backupProblem(now)) ?? "", /could not check/);
  answer({});
  assert.match((await backupProblem(now)) ?? "", /could not check/);
});
