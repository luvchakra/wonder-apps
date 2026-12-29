import "server-only";
import { createPublicKey, verify, type JsonWebKey } from "node:crypto";
import type { AppId } from "./model";

/**
 * Who is calling the pipeline's endpoint. A GitHub workflow proves which repository and branch it runs
 * for with a token GitHub signs for that run, so there is no shared password to store or leak.
 */
const ISSUER = "https://token.actions.githubusercontent.com";
export const AUDIENCE = "https://wonderapps.biz/releases";
/** The account that owns every app. Its number can't be taken over by renaming, as a name could. */
const OWNER_ID = "5313722";
export const REPOS: Record<string, AppId> = {
  "wonder-apps": "hub",
  "wonder-home": "home",
  // Renamed on 2026-12-29; its name before is still accepted, for a run started under it.
  "wonder-jobs": "works",
  "wonder-works": "works",
  "wonder-creator": "creator",
  "wonder-ark": "ark",
  "wonder-id": "id",
  waysofwise: "wise",
};

export type Caller = { app: AppId; /** Set when the run is for a pull request, which may only report that pull request's checks. */ pr: number | null };
type Jwk = JsonWebKey & { kid?: string };

let keys: { at: number; list: Jwk[] } | null = null;
async function keyFor(kid: string): Promise<Jwk | undefined> {
  const hit = keys?.list.find((k) => k.kid === kid);
  if (hit && Date.now() - keys!.at < 60 * 60_000) return hit;
  // An unknown key id is fetched for at most once a minute, so made-up tokens can't cause a flood.
  if (!keys || Date.now() - keys.at > 60_000) {
    const res = await fetch(`${ISSUER}/.well-known/jwks`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`signing keys answered ${res.status}`);
    keys = { at: Date.now(), list: ((await res.json()) as { keys: Jwk[] }).keys };
  }
  return keys.list.find((k) => k.kid === kid);
}
export const forgetKeys = () => void (keys = null);

const part = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as Record<string, unknown>;

/** Null for anything but a valid, unexpired token of one of our repositories' main branch or pull requests. */
export async function callerOf(authorization: string | null, now = Date.now()): Promise<Caller | null> {
  const token = /^Bearer (\S{20,8000})$/.exec(authorization ?? "")?.[1];
  const [h, p, s, extra] = token?.split(".") ?? [];
  if (!h || !p || !s || extra !== undefined) return null;
  let head: Record<string, unknown>;
  let c: Record<string, unknown>;
  try {
    [head, c] = [part(h), part(p)];
  } catch {
    return null;
  }
  if (head.alg !== "RS256" || typeof head.kid !== "string") return null;
  const jwk = await keyFor(head.kid);
  if (!jwk || !verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(s, "base64url"))) return null;

  const seconds = now / 1000;
  if (c.iss !== ISSUER || c.aud !== AUDIENCE || typeof c.exp !== "number" || c.exp < seconds - 30 || typeof c.nbf !== "number" || c.nbf > seconds + 60) return null;
  if (String(c.repository_owner_id) !== OWNER_ID || typeof c.repository !== "string") return null;
  const name = c.repository.split("/")[1] ?? "";
  if (!Object.hasOwn(REPOS, name)) return null;
  const app = REPOS[name];
  if (c.event_name === "pull_request") {
    const n = /^refs\/pull\/(\d+)\/merge$/.exec(String(c.ref))?.[1];
    return n ? { app, pr: Number(n) } : null;
  }
  return c.ref === "refs/heads/main" ? { app, pr: null } : null;
}
