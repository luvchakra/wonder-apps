import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { accessToken, ask, authorizeUrl, finish, heldChannel, openKept, SCOPE, sealKept, withChannel, withClient, withoutChannel, type Kept } from "../../src/lib/marketing/youtube/connect";
import { defaultAccount, defaultControls } from "../../src/lib/marketing/schema";

const CLIENT = { id: "123-abc.apps.googleusercontent.com", secret: "not-a-real-secret" };
const CH = { id: "UC1234567890123456789012", title: "Test", client: CLIENT.id, refresh: "refresh" };
const KEPT: Kept = { clients: [CLIENT], channels: [CH] };
const real = globalThis.fetch;
beforeEach(() => { process.env.CONNECTIONS_KEY_SECRET = "x".repeat(40); });
afterEach(() => { globalThis.fetch = real; });
const answers = (...l: [number, unknown][]) => { const asked: string[] = []; globalThis.fetch = (async (_u: unknown, o?: RequestInit) => { asked.push(String(o?.body ?? "")); const [status, body] = l.shift()!; return new Response(JSON.stringify(body), { status }); }) as typeof fetch; return asked; };

test("the connection opens only for the person who made it, and shows nothing when read", () => {
  const sealed = sealKept(KEPT, "a@example.com");
  assert.deepEqual(openKept(sealed, "a@example.com"), KEPT);
  for (const [c, who] of [[sealed, "b@example.com"], [`${sealed}x`, "a@example.com"], ["", "a@example.com"], [undefined, "a@example.com"]] as const) assert.deepEqual(openKept(c, who), { clients: [], channels: [] });
  assert.ok(!sealed.includes("secret") && !Buffer.from(sealed.split(".")[3], "base64url").toString("latin1").includes("not-a-real"));
});

test("a full connection still fits in a cookie", () => {
  let k: Kept = { clients: [], channels: [] };
  for (let i = 0; i < 9; i++) {
    const id = `12345678901${i}-${"a".repeat(32)}.apps.googleusercontent.com`;
    if (i < 3) k = withClient(k, { id, secret: "s".repeat(35) });
    k = withChannel(k, { id: `UC${String(i).repeat(22)}`, title: "The Ways of the Wise", client: k.clients[0].id, refresh: "r".repeat(110) });
  }
  assert.equal(k.channels.length, 6);
  assert.ok(sealKept(k, "a@example.com").length < 4000, String(sealKept(k, "a@example.com").length));
  assert.equal(withoutChannel(k, k.channels[0].id).channels.length, 5);
});

test("Google is asked for one permission, with proof that ties its answer to this browser", () => {
  const u = new URL(authorizeUrl(CLIENT.id, "random"));
  assert.equal(u.searchParams.get("scope"), SCOPE);
  assert.equal(u.searchParams.get("access_type"), "offline");
  assert.equal(u.searchParams.get("redirect_uri"), "https://wonderapps.biz/api/dashboard/marketing/youtube/callback");
  assert.ok(u.searchParams.get("state") && u.searchParams.get("code_challenge"));
  assert.ok(!u.href.includes(CLIENT.secret));
});

test("a connection without the permission, the API or a channel is refused, each with its reason", async () => {
  const t = { access_token: "a", refresh_token: "r", scope: SCOPE };
  const go = () => finish(CLIENT, "code", "random");
  answers([200, t], [200, { items: [{ id: CH.id, snippet: { title: "Test" } }] }]);
  assert.deepEqual(await go(), { ok: true, channel: { ...CH, refresh: "r" } });
  for (const [l, problem] of [[[[200, { ...t, scope: "openid" }]], "permission"], [[[200, t], [403, {}]], "api"], [[[200, t], [200, {}]], "channel"], [[[401, { error: "invalid_client" }]], "client"], [[[400, { error: "invalid_grant" }]], "google"]] as [[number, unknown][], string][]) {
    answers(...l);
    assert.deepEqual(await go(), { ok: false, problem });
  }
});

test("a withdrawn permission asks to connect again; a busy Google asks to wait", async () => {
  answers([200, { access_token: "a", expires_in: 3599 }]);
  assert.deepEqual(await accessToken(KEPT, CH.id), { ok: true, token: "a", seconds: 3599 });
  answers([400, { error: "invalid_grant" }]);
  assert.equal((await accessToken(KEPT, CH.id) as { status: number }).status, 409);
  answers([500, {}]);
  assert.equal((await accessToken(KEPT, CH.id) as { status: number }).status, 502);
  assert.equal((await accessToken({ clients: [], channels: [] }, CH.id) as { status: number }).status, 409);
});

test("a pause holds uploads, and rules that can't be read count as a pause", () => {
  const acc = { ...defaultAccount("waysofwise"), app: "waysofwise" as const, platform: "youtube" as const, version: 1, keyed: false, url: "https://www.youtube.com/@x", channelId: CH.id, mode: "on" as const };
  const m = { state: "ok" as const, controls: { ...defaultControls, version: 1 }, accounts: [acc] };
  assert.equal(heldChannel(m, CH.id), null);
  assert.match(heldChannel({ ...m, controls: { ...m.controls, paused: true } }, CH.id)!, /paused/);
  assert.match(heldChannel({ ...m, accounts: [{ ...acc, mode: "paused" }] }, CH.id)!, /The Ways Of Wise/);
  assert.match(heldChannel({ ...m, state: "error" }, CH.id)!, /can't be read/);
});

test("only a Google client and its secret can be saved", () => {
  const ok = (client: unknown) => ask.safeParse({ action: "connect", client }).success;
  assert.ok(ok(CLIENT));
  assert.ok(!ok({ ...CLIENT, id: "x" }) && !ok({ ...CLIENT, secret: "a b" }));
  assert.ok(ask.safeParse({ action: "connect" }).success);
  assert.ok(!ask.safeParse({ action: "token", channel: "../x" }).success);
});
