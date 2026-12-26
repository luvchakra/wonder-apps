import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { AUDIENCE, callerOf, forgetKeys } from "../../src/lib/releases/oidc";

const mine = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const now = Date.parse("2026-12-26T10:00:00Z");
const good = { iss: "https://token.actions.githubusercontent.com", aud: AUDIENCE, exp: now / 1000 + 300, nbf: now / 1000 - 10, repository: "owner/wonder-home", repository_owner_id: "5313722", ref: "refs/heads/main", event_name: "repository_dispatch" };

function token(claims: object, { key = mine.privateKey, head = {} } = {}) {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${b({ alg: "RS256", kid: "k1", ...head })}.${b(claims)}`;
  return `Bearer ${body}.${createSign("RSA-SHA256").update(body).sign(key).toString("base64url")}`;
}
async function call(authorization: string | null) {
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ keys: [{ ...mine.publicKey.export({ format: "jwk" }), kid: "k1" }] })) as typeof fetch;
  forgetKeys();
  try {
    return await callerOf(authorization, now);
  } finally {
    globalThis.fetch = orig;
  }
}

test("a signed run of an app's main branch is that app; a pull request is only that pull request", async () => {
  assert.deepEqual(await call(token(good)), { app: "home", pr: null });
  assert.deepEqual(await call(token({ ...good, event_name: "pull_request", ref: "refs/pull/81/merge" })), { app: "home", pr: 81 });
});

test("everything else is refused", async () => {
  const bad: Record<string, string | null> = {
    nothing: null,
    "not a token": "Bearer abcdefghijklmnopqrstuvwxyz",
    "another signature": token(good, { key: other.privateKey }),
    "no signature algorithm": token(good, { head: { alg: "none" } }),
    "unknown key": token(good, { head: { kid: "k2" } }),
    expired: token({ ...good, exp: now / 1000 - 60 }),
    "not yet valid": token({ ...good, nbf: now / 1000 + 600 }),
    "another audience": token({ ...good, aud: "https://github.com/owner" }),
    "another issuer": token({ ...good, iss: "https://example.com" }),
    "another owner": token({ ...good, repository_owner_id: "1" }),
    "another repository": token({ ...good, repository: "owner/toString" }),
    "another branch": token({ ...good, ref: "refs/heads/claude/x" }),
    "a tag": token({ ...good, ref: "refs/tags/main" }),
  };
  for (const [what, t] of Object.entries(bad)) assert.equal(await call(t), null, what);
});
