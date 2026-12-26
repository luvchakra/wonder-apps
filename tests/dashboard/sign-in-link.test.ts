import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { GET as verify } from "../../src/app/api/dashboard/auth/verify/route";
import { cookieNames, LOGIN_LINK_TTL_S } from "../../src/lib/dashboard/config";
import { signInEmail } from "../../src/lib/dashboard/sign-in-email";
import { hashNonce, signToken } from "../../src/lib/dashboard/tokens";

const names = ["DASHBOARD_SESSION_SECRET", "DASHBOARD_ALLOWED_EMAILS"] as const;
const saved = names.map((n) => process.env[n]);
const NONCE = "browser-random";
const START = Date.UTC(2026, 11, 26, 6, 0, 0);
let ip = 0;

beforeEach(() => {
  process.env.DASHBOARD_SESSION_SECRET = "x".repeat(40);
  process.env.DASHBOARD_ALLOWED_EMAILS = "founder@example.com";
  mock.timers.enable({ apis: ["Date"], now: START });
});
afterEach(() => {
  mock.timers.reset();
  names.forEach((n, i) => (saved[i] === undefined ? delete process.env[n] : (process.env[n] = saved[i])));
});

const link = (email = "founder@example.com") => signToken("login", { sub: email, nh: hashNonce(NONCE) }, LOGIN_LINK_TTL_S)!;
const open = (token: string, minutesLater: number, cookie = `${cookieNames().challenge}=${NONCE}`) => {
  mock.timers.setTime(START + minutesLater * 60_000);
  return verify(new Request(`https://wonderapps.biz/api/dashboard/auth/verify?t=${token}`, { headers: { cookie, "x-forwarded-for": `10.1.0.${++ip}` } }));
};
const reason = (res: Response) => new URL(res.headers.get("location")!).searchParams.get("e");

test("a sign-in link still works when its email arrives late", async () => {
  const res = await open(link(), 29);
  assert.equal(new URL(res.headers.get("location")!).pathname, "/dashboard");
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.some((c) => c.startsWith(`${cookieNames().session}=v1.`)));
  // Opening the link clears the browser's half of it, so it can't be opened again.
  assert.ok(cookies.some((c) => c.startsWith(`${cookieNames().challenge}=;`) && /Max-Age=0/i.test(c)));
  assert.equal(reason(await open(link(), 29, "")), "browser");
});

test("a sign-in link stops working after 30 minutes", async () => {
  assert.equal(reason(await open(link(), 31)), "expired");
});

test("a sign-in link is refused in another browser and for an address without access", async () => {
  assert.equal(reason(await open(link(), 1, `${cookieNames().challenge}=other`)), "browser");
  assert.equal(reason(await open(link("stranger@example.com"), 1)), "denied");
});

test("the email says how long the link lasts", () => {
  const mail = signInEmail("https://wonderapps.biz/x");
  assert.match(mail.text, /30 minutes/);
  assert.match(mail.html, /30 minutes/);
});
