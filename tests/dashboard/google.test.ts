import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { GET as start } from "../../src/app/api/dashboard/auth/google/route";
import { GET as callback } from "../../src/app/api/dashboard/auth/google/callback/route";
import { flowValues } from "../../src/lib/dashboard/google";
import { sessionFromToken } from "../../src/lib/dashboard/tokens";

const CLIENT = "client-id";
const RANDOM = "browser-random";
const realFetch = globalThis.fetch;
const names = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_ALLOWED_EMAILS", "DASHBOARD_GOOGLE_CLIENT_ID", "DASHBOARD_GOOGLE_CLIENT_SECRET"] as const;
const saved = names.map((n) => process.env[n]);
let ip = 0;
let sent: URLSearchParams | null;

beforeEach(() => {
  process.env.DASHBOARD_SESSION_SECRET = "x".repeat(40);
  process.env.DASHBOARD_ALLOWED_EMAILS = "founder@gmail.com,team@example.com";
  process.env.DASHBOARD_GOOGLE_CLIENT_ID = CLIENT;
  process.env.DASHBOARD_GOOGLE_CLIENT_SECRET = "client-secret";
  sent = null;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  names.forEach((n, i) => (saved[i] === undefined ? delete process.env[n] : (process.env[n] = saved[i])));
});

const good = () => ({ iss: "https://accounts.google.com", aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 600, nonce: flowValues(RANDOM).nonce, email: "Founder@gmail.com", email_verified: true });

function googleAnswers(claims: Record<string, unknown>, status = 200) {
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    sent = init.body as URLSearchParams;
    const idToken = `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
    return Response.json(status === 200 ? { id_token: idToken } : { error: "invalid_grant" }, { status });
  }) as typeof fetch;
}

const comeBack = (query: Record<string, string> = { code: "c", state: flowValues(RANDOM).state }, cookie = `wa_google=${RANDOM}`) =>
  callback(new Request(`http://localhost/api/dashboard/auth/google/callback?${new URLSearchParams(query)}`, { headers: { cookie, "x-forwarded-for": `10.0.0.${ip++}` } }));

const sessionOf = (res: Response) => sessionFromToken(/wa_session=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1]);
const errorOf = (res: Response) => new URL(res.headers.get("location")!).searchParams.get("e");

test("the start sends the browser to Google with values derived from its cookie", async () => {
  const res = await start(new Request("http://localhost/api/dashboard/auth/google"));
  const to = new URL(res.headers.get("location")!);
  const random = /wa_google=([^;]+)/.exec(res.headers.get("set-cookie")!)![1];
  const { state, nonce, verifier } = flowValues(random);
  assert.equal(to.origin, "https://accounts.google.com");
  assert.equal(to.searchParams.get("state"), state);
  assert.equal(to.searchParams.get("nonce"), nonce);
  assert.equal(to.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  assert.ok(!to.href.includes(random) && !to.href.includes(verifier) && !to.href.includes("client-secret"));
});

test("without both settings, nothing goes to Google", async () => {
  delete process.env.DASHBOARD_GOOGLE_CLIENT_SECRET;
  assert.equal(errorOf(await start(new Request("http://localhost/api/dashboard/auth/google"))), "config");
  assert.equal(errorOf(await comeBack()), "config");
});

test("an allowed address gets a session", async () => {
  googleAnswers(good());
  const res = await comeBack();
  assert.equal(new URL(res.headers.get("location")!).pathname, "/dashboard");
  assert.deepEqual(sessionOf(res), { email: "founder@gmail.com" });
  assert.equal(sent!.get("code_verifier"), flowValues(RANDOM).verifier);
});

test("an answer this browser didn't ask for never reaches Google", async () => {
  googleAnswers(good());
  for (const res of [await comeBack({ code: "c", state: "wrong" }), await comeBack(undefined, ""), await comeBack({ error: "access_denied", state: flowValues(RANDOM).state })]) {
    assert.equal(errorOf(res), "google");
    assert.equal(sessionOf(res), null);
  }
  assert.equal(sent, null);
});

test("a refused code shows the retry message", async () => {
  googleAnswers({}, 400);
  const log = console.error;
  console.error = () => {};
  try {
    assert.equal(errorOf(await comeBack()), "google");
  } finally {
    console.error = log;
  }
});

const refused: [string, Record<string, unknown>][] = [
  ["an address that isn't allowed", { email: "stranger@gmail.com" }],
  ["an unverified address", { email_verified: false }],
  ["a token for another client", { aud: "someone-else" }],
  ["a token from another issuer", { iss: "https://example.com" }],
  ["an expired token", { exp: 1 }],
  ["a replayed token", { nonce: "old" }],
  ["an allowed address Google doesn't host", { email: "team@example.com" }],
];
for (const [name, change] of refused)
  test(`${name} is refused`, async () => {
    googleAnswers({ ...good(), ...change });
    const res = await comeBack();
    assert.equal(errorOf(res), "denied");
    assert.equal(sessionOf(res), null);
  });

test("a Workspace address on the allow-list gets in", async () => {
  googleAnswers({ ...good(), email: "team@example.com", hd: "example.com" });
  assert.deepEqual(sessionOf(await comeBack()), { email: "team@example.com" });
});

test("signing in again for Connections comes back there, and nowhere else can be asked for", async () => {
  const at = async (to: string) => {
    const res = await start(new Request(`http://localhost/api/dashboard/auth/google?to=${to}`, { headers: { "x-forwarded-for": `10.1.0.${ip++}` } }));
    const random = /wa_google=([^;]+)/.exec(res.headers.get("set-cookie")!)![1];
    googleAnswers({ ...good(), nonce: flowValues(random).nonce });
    const back = await comeBack({ code: "c", state: flowValues(random).state }, `wa_google=${random}`);
    return new URL(back.headers.get("location")!).pathname;
  };
  assert.equal(await at("connections"), "/dashboard/connections");
  assert.equal(await at("https%3A%2F%2Fevil.example"), "/dashboard");
});
