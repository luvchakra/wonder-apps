import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { seal, unseal, vaultReady } from "@/lib/connections/vault";
import { dashboardConfig } from "@/lib/dashboard/config";
import { flowValues } from "@/lib/dashboard/google";
import { APPS } from "../schema";
import type { Marketing } from "../store";

/**
 * The connection to the founder's own YouTube channels, for the upload page. Google's authorization
 * code flow with PKCE, run on the server. What Google gives is kept in a cookie in the founder's own browser, encrypted
 * with the Connections vault and out of reach of page scripts. Only when the founder chooses files from Google Drive, so
 * that uploads run with the PC off, is it also kept in the database, encrypted the same way (queue.ts; founder's
 * decision, 2026-12-29). It is never in a log or an answer. The page itself gets an access token that ends within the hour.
 */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
/** The one permission that covers uploads, pictures, playlists and subtitles. */
export const SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
/** Only the files the founder picks on Google's own page. Google allows no other permission beside it there. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const TIMEOUT_MS = 10_000;
/** Browsers keep a cookie for 400 days at most. */
export const KEEP_S = 180 * 86_400;
export const GO_S = 10 * 60;
export const youtubeRedirectUri = () => `${dashboardConfig.origin()}/api/dashboard/marketing/youtube/callback`;

const clientId = z.string().trim().regex(/^\d+-[\w-]+\.apps\.googleusercontent\.com$/, "The client ID ends in .apps.googleusercontent.com. Copy it again.");
const secret = z.string().trim().regex(/^[\w-]{15,100}$/, "That doesn't look like a client secret. Copy it again.");
export const channelId = z.string().regex(/^UC[\w-]{22}$/);
export const ask = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), client: z.object({ id: clientId, secret }).optional() }),
  z.object({ action: z.literal("token"), channel: channelId }),
  z.object({ action: z.literal("disconnect"), channel: channelId }),
  z.object({ action: z.literal("pick"), channel: channelId }),
]);

const kept = z.object({
  clients: z.array(z.object({ id: clientId, secret })).max(3),
  channels: z.array(z.object({ id: channelId, title: z.string().max(100), client: clientId, refresh: z.string().max(600) })).max(6),
  /** Google Drive accounts, on the server only. The id is Google's own number for the account, not its address. */
  drives: z.array(z.object({ id: z.string().regex(/^[\w-]{1,60}$/), client: clientId, refresh: z.string().max(600) })).max(6).optional(),
});
export type Kept = z.infer<typeof kept>;
export type Drive = NonNullable<Kept["drives"]>[number];
const NONE: Kept = { clients: [], channels: [] };
/** Whose connection the server's own copy is. No session can have this name. */
export const SERVER = "the server";
const ref = (email: string) => `youtube-upload:${email}`;

/** What this browser holds, for this person only. Anything that can't be opened counts as nothing. */
export function openKept(cookie: string | undefined, email: string): Kept {
  const plain = cookie ? unseal(ref(email), cookie) : null;
  if (!plain) return NONE;
  try {
    const ok = kept.safeParse(JSON.parse(plain.toString("utf8")));
    return ok.success ? ok.data : NONE;
  } catch {
    return NONE;
  }
}
export const sealKept = (k: Kept, email: string) => seal(ref(email), Buffer.from(JSON.stringify(k)));
export const canKeep = vaultReady;

/** The newest client first: it is the one used for the next channel. */
export const withClient = (k: Kept, client: { id: string; secret: string }): Kept => ({ ...k, clients: [client, ...k.clients.filter((c) => c.id !== client.id)].slice(0, 3) });
export const withChannel = (k: Kept, ch: Kept["channels"][number]): Kept => ({ ...k, channels: [ch, ...k.channels.filter((c) => c.id !== ch.id)].slice(0, 6) });
export const withoutChannel = (k: Kept, id: string): Kept => ({ ...k, channels: k.channels.filter((c) => c.id !== id) });

export const withDrive = (k: Kept, d: Drive): Kept => ({ ...k, drives: [d, ...(k.drives ?? []).filter((x) => x.id !== d.id)].slice(0, 6) });
/** This browser's channels first, then those only the server holds. */
export function together(a: Kept, b: Kept): Kept {
  return {
    clients: [...a.clients, ...b.clients.filter((c) => !a.clients.some((x) => x.id === c.id))],
    channels: [...a.channels, ...b.channels.filter((c) => !a.channels.some((x) => x.id === c.id))],
    drives: b.drives,
  };
}

/** Google's page. With `drive`, the one on which the founder picks files; their ids come back with the answer. */
export function authorizeUrl(client: string, random: string, drive = false): string {
  const { state, verifier } = flowValues(random);
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client,
    redirect_uri: youtubeRedirectUri(),
    response_type: "code",
    scope: drive ? DRIVE_SCOPE : SCOPE,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Google gives a lasting permission only when it asks again.
    access_type: "offline",
    prompt: drive ? "consent" : "select_account consent",
    ...(drive ? { trigger_onepick: "true", allow_multiple: "true" } : {}),
  }).toString();
  return url.toString();
}

type Tokens = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown; error?: unknown };
async function tokens(body: Record<string, string>): Promise<{ ok: true; body: Tokens } | { ok: false; error: string }> {
  try {
    const res = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as Tokens;
    return res.ok && typeof b.access_token === "string" ? { ok: true, body: b } : { ok: false, error: typeof b.error === "string" ? b.error : `HTTP ${res.status}` };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

/** Why connecting didn't work: a key of PROBLEMS on the page. */
export type Problem = "cancelled" | "client" | "permission" | "api" | "channel" | "google" | "drive" | "saved";
export async function finish(client: { id: string; secret: string }, code: string, random: string): Promise<{ ok: true; channel: Kept["channels"][number] } | { ok: false; problem: Problem }> {
  const t = await tokens({ grant_type: "authorization_code", code, client_id: client.id, client_secret: client.secret, redirect_uri: youtubeRedirectUri(), code_verifier: flowValues(random).verifier });
  if (!t.ok) {
    console.error("[youtube] the connection wasn't finished:", t.error);
    return { ok: false, problem: t.error === "invalid_client" ? "client" : "google" };
  }
  if (typeof t.body.refresh_token !== "string" || !String(t.body.scope ?? "").split(" ").includes(SCOPE)) return { ok: false, problem: "permission" };
  try {
    const res = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${t.body.access_token}` }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as { items?: { id?: string; snippet?: { title?: string } }[] };
    if (!res.ok) {
      console.error(`[youtube] the channel couldn't be read: HTTP ${res.status}`);
      return { ok: false, problem: res.status === 403 ? "api" : "google" };
    }
    const id = channelId.safeParse(b.items?.[0]?.id);
    if (!id.success) return { ok: false, problem: "channel" };
    return { ok: true, channel: { id: id.data, title: (b.items![0].snippet?.title ?? "YouTube channel").slice(0, 100), client: client.id, refresh: t.body.refresh_token } };
  } catch {
    return { ok: false, problem: "google" };
  }
}

/** After the founder picked files: the lasting permission for them, and a token to read them now. */
export async function finishDrive(client: { id: string; secret: string }, code: string, random: string, known: Drive[]): Promise<{ ok: true; drive: Drive; token: string } | { ok: false; problem: Problem }> {
  const t = await tokens({ grant_type: "authorization_code", code, client_id: client.id, client_secret: client.secret, redirect_uri: youtubeRedirectUri(), code_verifier: flowValues(random).verifier });
  if (!t.ok) {
    console.error("[youtube] Google Drive wasn't connected:", t.error);
    return { ok: false, problem: t.error === "invalid_client" ? "client" : "google" };
  }
  const token = String(t.body.access_token);
  if (!String(t.body.scope ?? "").split(" ").includes(DRIVE_SCOPE)) return { ok: false, problem: "permission" };
  try {
    const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(permissionId)", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const b = (await res.json().catch(() => ({}))) as { user?: { permissionId?: string } };
    const id = b.user?.permissionId;
    if (!res.ok || !id) {
      console.error(`[youtube] Google Drive couldn't be read: HTTP ${res.status}`);
      return { ok: false, problem: res.status === 403 ? "drive" : "google" };
    }
    const refresh = typeof t.body.refresh_token === "string" ? t.body.refresh_token : known.find((d) => d.id === id && d.client === client.id)?.refresh;
    return refresh ? { ok: true, drive: { id, client: client.id, refresh }, token } : { ok: false, problem: "permission" };
  } catch {
    return { ok: false, problem: "google" };
  }
}

/** A token that ends within the hour, for a channel or, with `drive`, for the picked files of a Google Drive account. */
export async function accessToken(k: Kept, id: string, drive = false): Promise<{ ok: true; token: string; seconds: number } | { ok: false; status: number; error: string }> {
  const ch = drive ? k.drives?.find((c) => c.id === id) : k.channels.find((c) => c.id === id);
  const client = k.clients.find((c) => c.id === ch?.client);
  if (!ch || !client) return { ok: false, status: 409, error: drive ? "Google Drive isn't connected any more. Choose the files again." : "This channel isn't connected in this browser. Connect it again." };
  const t = await tokens({ grant_type: "refresh_token", refresh_token: ch.refresh, client_id: client.id, client_secret: client.secret });
  if (t.ok) return { ok: true, token: String(t.body.access_token), seconds: Number(t.body.expires_in) || 3000 };
  console.error("[youtube] no access token:", t.error);
  return ["invalid_grant", "invalid_client", "unauthorized_client"].includes(t.error)
    ? { ok: false, status: 409, error: drive ? "Google Drive no longer gives access. Choose the files again." : "Google no longer accepts this connection. Connect the channel again." }
    : { ok: false, status: 502, error: "Google can't be reached. Try again in a minute." };
}

/** Tells Google to forget the permission too. The cookie goes whatever Google answers. */
export async function revoke(k: Kept, id: string): Promise<boolean> {
  const ch = k.channels.find((c) => c.id === id);
  if (!ch) return true;
  return fetch(REVOKE_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: ch.refresh }), cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }).then((r) => r.ok, () => false);
}

/** Why nothing may go to this channel now, from the marketing rules. Rules that can't be read count as paused. */
export function heldChannel(m: Pick<Marketing, "state" | "controls" | "accounts">, id: string): string | null {
  if (m.state !== "ok") return "The marketing rules can't be read, so nothing is uploaded. Try again in a minute.";
  if (m.controls.paused) return "All marketing is paused. Resume it under Plan and rules first.";
  const acc = m.accounts.find((a) => a.platform === "youtube" && a.channelId === id);
  return acc?.url && acc.mode !== "on" ? `YouTube is ${acc.mode} for ${APPS.find((a) => a.id === acc.app)!.name}. Turn it on under its Marketing page first.` : null;
}
