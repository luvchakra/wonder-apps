import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { annotation, look } from "../../.github/builder/guard.mjs";
import { spentBy } from "../../.github/builder/ledger.mjs";
import { costOf, priceOf, startMeter, usageReader } from "../../.github/builder/meter.mjs";
import { limitFrom, logLine, MOST, outcomeOf } from "../../.github/builder/run.mjs";

const OPUS = "claude-opus-9-9";
const KEY = "the-real-key";

/** The API's place in a test: answers every request with these tokens, and remembers what it was sent. */
async function api(answer: { status?: number; body: string; type?: string }) {
  const seen: IncomingMessage["headers"][] = [];
  const server = createServer((req, res) => {
    seen.push(req.headers);
    req.resume().on("end", () => res.writeHead(answer.status ?? 200, { "content-type": answer.type ?? "application/json", "x-secret": KEY }).end(answer.body));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, stop: () => new Promise((ok) => (server.closeAllConnections(), server.close(ok))) };
}
const ask = (url: string, password: string, model = OPUS, path = "/v1/messages", method = "POST") =>
  fetch(url + path, { method, headers: { "x-api-key": password, "anthropic-version": "1", cookie: "no" }, ...(method === "POST" && { body: JSON.stringify({ model, max_tokens: 1000 }) }) });

test("the cost is counted from the tokens the API reports", () => {
  assert.equal(costOf(OPUS, { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  assert.equal(costOf("claude-sonnet-9-9", { cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }), 0.1 + 2.5 + 4);
  assert.equal(priceOf("claude-fable-9-9"), undefined);
});

test("a stream's last figures count, wherever the network cuts it", () => {
  const stream = 'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":10,"output_tokens":1}}}\n\ndata: {"type":"message_delta","usage":{"output_tokens":70}}\n\n';
  for (const cut of [1, 40, 100, stream.length]) {
    const r = usageReader(1000);
    r.add(stream.slice(0, cut), true);
    r.add(stream.slice(cut), true);
    assert.deepEqual(r.end(true), { input_tokens: 10, output_tokens: 70 });
  }
  const broken = usageReader(1000);
  broken.add(stream.slice(0, 110), true);
  assert.equal((broken.end(true) as { output_tokens?: number }).output_tokens, 1000, "a stream that broke off counts as the most it could have been");
});

test("the meter puts the key on the request, never on the answer", async () => {
  const there = await api({ body: JSON.stringify({ usage: { input_tokens: 1e5, output_tokens: 0 } }) });
  const meter = await startMeter({ key: KEY, limit: 1, upstream: there.url });
  const res = await ask(meter.url, meter.password);
  assert.equal(res.status, 200);
  assert.equal(there.seen[0]["x-api-key"], KEY);
  assert.equal(there.seen[0].cookie, undefined);
  assert.ok(![...res.headers].flat().join().includes(KEY));
  assert.equal(meter.spent.dollars, 0.4);
  await meter.stop();
  await there.stop();
});

test("the meter refuses a wrong password, another address and another kind of model without asking the API", async () => {
  const there = await api({ body: "{}" });
  const meter = await startMeter({ key: KEY, limit: 1, upstream: there.url });
  assert.equal((await ask(meter.url, "wrong")).status, 401);
  assert.equal((await ask(meter.url, meter.password, OPUS, "/v1/files")).status, 404);
  assert.equal((await ask(meter.url, meter.password, OPUS, "/v1/messages/batches")).status, 404);
  assert.equal((await ask(meter.url, meter.password, OPUS, "/v1/models", "GET")).status, 404);
  assert.equal((await ask(meter.url, meter.password, "claude-fable-9-9")).status, 400);
  assert.equal(there.seen.length, 0);
  await meter.stop();
  await there.stop();
});

test("once the limit is reached the next request isn't sent", async () => {
  const there = await api({ body: JSON.stringify({ usage: { input_tokens: 0, output_tokens: 1e5 } }) });
  const meter = await startMeter({ key: KEY, limit: 2, upstream: there.url });
  assert.equal((await ask(meter.url, meter.password)).status, 200);
  assert.equal((await ask(meter.url, meter.password)).status, 400);
  assert.equal(there.seen.length, 1);
  assert.equal(outcomeOf({ end: "error" }, meter.spent.problem), "The limit for this run was reached.");
  await meter.stop();
  await there.stop();
});

test("used-up credits are said in plain words", async () => {
  const there = await api({ status: 400, body: JSON.stringify({ error: { message: "Your credit balance is too low to access the Anthropic API." } }) });
  const meter = await startMeter({ key: KEY, limit: 2, upstream: there.url });
  await ask(meter.url, meter.password);
  assert.equal(outcomeOf({ end: "error" }, meter.spent.problem), "The API credits are used up.");
  assert.equal(meter.spent.dollars, 0);
  await meter.stop();
  await there.stop();
});

test("one run never costs more than the most, whatever is asked for", () => {
  assert.deepEqual(["", undefined, "abc", "3", "900", "-4", "Infinity"].map(limitFrom), [5, 5, 5, 3, MOST, 0.1, 5]);
});

test("the last 31 days are added up, and a run that left no cost counts as the most", () => {
  const run = (id: number, more = {}) => ({ id, display_title: "Builder", status: "completed", conclusion: "success", run_attempt: 1, ...more });
  const names = ["builder-cost-1-1-250", "builder-cost-2-1-100", "builder-cost-2-2-50", "release-tests-9", "builder-cost-7-1-900"];
  assert.equal(spentBy([run(1), run(2, { run_attempt: 2 })], names, 9), 4);
  assert.equal(spentBy([run(1), run(3, { conclusion: "failure" })], names, 9), 2.5 + MOST);
  assert.equal(spentBy([run(1), run(2, { run_attempt: 3 })], names, 9), 4 + MOST);
  assert.equal(spentBy([run(9, { status: "in_progress" }), run(4, { status: "queued" }), run(5, { conclusion: "skipped" }), run(6, { display_title: "Builder, test without a key" })], names, 9), 0);
});

test("a change to workflows, rules or keys is refused, and links are too", () => {
  const files = [".github/workflows/ci.yml", ".claude/settings.json", "CLAUDE.md", "src/AGENTS.md", ".env", ".env.local", ".npmrc", "scripts/release.mjs"];
  assert.deepEqual(look(files.map((f) => ["100644", f])).refused, files);
  assert.deepEqual(look([["120000", "src/a"], ["160000", "lib"]]).refused, ["src/a", "lib"]);
  assert.deepEqual(look([["100644", "src/a.ts"], ["000000", "src/gone.ts"], ["100644", ".env.example"]]), { refused: [], careful: [] });
  assert.deepEqual(look([["100644", "package-lock.json"], ["100644", "supabase/migrations/1.sql"]]).careful, ["packages", "the database"]);
});

test("what the agent writes can't give the log orders", () => {
  assert.equal(logLine("a\n::error::b\r::set-output::c"), "| a\n| ::error::b\n| ::set-output::c");
  assert.equal(annotation("notice", "T", "a%\n::error::b"), "::notice title=T::a%25%0A::error::b");
});

test("only the builder's own workflow names the key, and only a person can start it, from main", () => {
  const dir = ".github/workflows/";
  const naming = readdirSync(dir).filter((f) => /CLAUDE_API_KEY|secrets\s*\[|toJSON\(\s*secrets|secrets:\s*inherit|pull_request_target/i.test(readFileSync(dir + f, "utf8")));
  assert.deepEqual(naming, ["builder.yml"]);
  const text = readFileSync(`${dir}builder.yml`, "utf8");
  assert.deepEqual(text.match(/\$\{\{[^}]*secrets\.[^}]*\}\}/g), ["${{ secrets.CLAUDE_API_KEY != '' }}", "${{ !inputs.test && secrets.CLAUDE_API_KEY || '' }}"]);
  assert.match(text, /^on:\n {2}workflow_dispatch:\n/m);
  assert.doesNotMatch(text.slice(text.indexOf("\non:"), text.indexOf("\npermissions:")), /^ {2}(?!workflow_dispatch:)\w/m);
  assert.match(text, /if: github\.ref == 'refs\/heads\/main' && github\.actor == github\.repository_owner/);
  for (const line of text.split("\n").filter((l) => /\$\{\{.*inputs\./.test(l))) assert.match(line, /^\s*(- )?[\w-]+: /, "what is typed in is never put into a command");
});
