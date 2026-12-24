import { createHash } from "node:crypto";
import { z } from "zod";
import { dashboardConfig } from "./config";

/**
 * "Continue with Google" for the dashboard: OpenID Connect authorization code flow with PKCE,
 * run entirely on the server. Google only proves who someone is; the allow-list still decides
 * whether they get in, and nothing Google returns is stored.
 */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const TIMEOUT_MS = 10_000;

export const googleRedirectUri = () => `${dashboardConfig.origin()}/api/dashboard/auth/google/callback`;

/**
 * The browser holds one random value in an HttpOnly cookie. Everything that ties Google's answer
 * to that browser is derived from it, so there is nothing to store on the server.
 */
export function flowValues(random: string) {
  const derive = (label: string) => createHash("sha256").update(`${label}:${random}`).digest("hex");
  return { state: derive("state"), nonce: derive("nonce"), verifier: derive("pkce") };
}

export function googleAuthorizeUrl(clientId: string, random: string): string {
  const { state, nonce, verifier } = flowValues(random);
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

const claimsSchema = z.object({
  iss: z.string().refine((v) => ISSUERS.includes(v)),
  aud: z.string(),
  exp: z.number(),
  nonce: z.string(),
  email: z.string().email(),
  email_verified: z.literal(true),
  hd: z.string().optional(),
});

/**
 * The address in an ID token, or null if any claim is wrong. Google vouches for an address only when
 * it hosts the mailbox (Gmail, or a Workspace domain, which sets `hd`). Any other address on a Google
 * account may have changed hands since it was verified, so those people use the email link.
 */
export function emailFromIdToken(idToken: string, expected: { clientId: string; nonce: string }): string | null {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = claimsSchema.safeParse(payload);
  if (!parsed.success) return null;
  const c = parsed.data;
  if (c.aud !== expected.clientId || c.nonce !== expected.nonce || c.exp <= Math.floor(Date.now() / 1000)) return null;
  const email = c.email.toLowerCase();
  return email.endsWith("@gmail.com") || c.hd ? email : null;
}

/**
 * Swaps the one-time code for the signed-in address. The ID token comes straight from Google over
 * TLS in answer to our client secret, which is why its signature needs no separate check
 * (OpenID Connect Core 3.1.3.7). Never pass `emailFromIdToken` a token that came from a browser.
 */
export async function exchangeGoogleCode(client: { id: string; secret: string }, code: string, random: string): Promise<{ ok: true; email: string | null } | { ok: false; reason: string }> {
  const { nonce, verifier } = flowValues(random);
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: client.id, client_secret: client.secret, redirect_uri: googleRedirectUri(), grant_type: "authorization_code", code_verifier: verifier }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
    if (!res.ok || typeof body.id_token !== "string") return { ok: false, reason: `HTTP ${res.status} ${typeof body.error === "string" ? body.error : "no ID token"}` };
    return { ok: true, email: emailFromIdToken(body.id_token, { clientId: client.id, nonce }) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.name : "request failed" };
  }
}
