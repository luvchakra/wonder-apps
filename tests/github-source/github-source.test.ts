import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { contentsUrl, fetchSourceFile } from "../../src/lib/github-source";
import { TRACKER_SOURCES } from "../../src/lib/tracker-parsers";

const RAW = "https://raw.githubusercontent.com/o/r/main/docs/PROGRESS.md";
const API = "https://api.github.com/repos/o/r/contents/docs/PROGRESS.md?ref=main";
const TOKEN = "e2e-not-a-real-token";
const original = { fetch: globalThis.fetch, warn: console.warn };

afterEach(() => {
  globalThis.fetch = original.fetch;
  console.warn = original.warn;
  delete process.env.GITHUB_SOURCE_TOKEN;
});

function script(answers: Record<string, () => Response>) {
  const calls: { url: string; auth: string | null }[] = [];
  const logs: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    return answers[url]();
  }) as typeof fetch;
  console.warn = (...a: unknown[]) => void logs.push(JSON.stringify(a));
  return { calls, logs };
}

test("without a token, the raw URL is read with no credentials", async () => {
  const { calls } = script({ [RAW]: () => new Response("raw") });
  assert.equal(await fetchSourceFile(RAW), "raw");
  assert.deepEqual(calls, [{ url: RAW, auth: null }]);
});

test("with a token, the file is read through the API", async () => {
  process.env.GITHUB_SOURCE_TOKEN = TOKEN;
  const { calls } = script({ [API]: () => new Response("api") });
  assert.equal(await fetchSourceFile(RAW), "api");
  assert.deepEqual(calls, [{ url: API, auth: `Bearer ${TOKEN}` }]);
});

for (const [name, answer] of [
  ["refused", () => new Response("", { status: 401 })],
  ["unreachable", () => { throw new Error(`down ${TOKEN}`); }],
] as const) {
  test(`when the token read is ${name}, the raw URL is read without the token`, async () => {
    process.env.GITHUB_SOURCE_TOKEN = TOKEN;
    const { calls, logs } = script({ [API]: answer, [RAW]: () => new Response("raw") });
    assert.equal(await fetchSourceFile(RAW), "raw");
    assert.deepEqual(calls.at(-1), { url: RAW, auth: null });
    assert.equal(logs.length, 1);
    assert.ok(!logs[0].includes(TOKEN));
  });
}

test("when both reads fail, the error carries only the status", async () => {
  process.env.GITHUB_SOURCE_TOKEN = TOKEN;
  script({ [API]: () => new Response("", { status: 404 }), [RAW]: () => new Response("", { status: 404 }) });
  await assert.rejects(fetchSourceFile(RAW), { message: "GitHub returned 404" });
});

test("every tracker source has an API address", () => {
  for (const { raw } of Object.values(TRACKER_SOURCES)) assert.ok(contentsUrl(raw));
  assert.equal(contentsUrl("https://example.com/x.md"), null);
});
