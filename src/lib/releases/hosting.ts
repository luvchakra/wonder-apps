import "server-only";
import { seal, unseal, vaultReady } from "@/lib/connections/vault";
import type { AppId, Suite } from "./model";
import { readKeys, saveKey } from "./store";

/**
 * Switches which version of an app its live address shows, through the hosting service's API. Each app has
 * its own key, encrypted in private.release_keys. RELEASE_HOSTING_KEY is only a fallback for this site
 * itself, normally not set ("team/project/key"). A key is never logged or sent to a page.
 */
const API = "https://api.vercel.com";
export const HOSTS: Record<AppId, string> = { home: "home.wonderapps.biz", ark: "ark.wonderapps.biz", works: "works.wonderapps.biz", wise: "waysofwise.com", id: "id.wonderapps.biz", creator: "creator.wonderapps.biz", hub: "wonderapps.biz" };
/** Where an app says which version is live, when it isn't /api/version. */
const VERSION_PATHS: Partial<Record<AppId, string>> = { id: "/.well-known/version.json" };

export type Hosting = { app: AppId; key: string; project: string; team: string | null };
const ref = (app: AppId) => `release-key:${app}`;

function fromEnv(app: AppId): Hosting | null {
  const [team, project, key] = (process.env.RELEASE_HOSTING_KEY ?? "").trim().split("/");
  return app === "hub" && team && project && key ? { app, team, project, key } : null;
}

export async function hostingFor(app: AppId): Promise<Hosting | null> {
  const k = (await readKeys()).find((x) => x.app === app);
  const key = k && unseal(ref(app), k.sealed)?.toString("utf8");
  return k && key ? { app, key, project: k.project_id, team: k.team_id } : fromEnv(app);
}

export type KeyState = { last4: string; updatedAt: string | null } | null;
/** Which apps can be switched from here, for the page: the key's last four characters, never the key. */
export async function keyStates(): Promise<Partial<Record<AppId, KeyState>>> {
  const out: Partial<Record<AppId, KeyState>> = {};
  const env = fromEnv("hub");
  if (env) out.hub = { last4: env.key.slice(-4), updatedAt: null };
  for (const k of await readKeys()) if (Object.hasOwn(HOSTS, k.app)) out[k.app as AppId] = { last4: k.last4, updatedAt: k.updated_at };
  return out;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRY_MS = 3000;

async function call(key: string, team: string | null, path: string, body?: object): Promise<{ status: number; json: Record<string, unknown> }> {
  const url = new URL(path, API);
  if (team) url.searchParams.set("teamId", team);
  const ask = () =>
    fetch(url, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${key}`, ...(body && { "Content-Type": "application/json" }) },
      ...(body && { body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  let res = await ask();
  // Now and then its front door answers with a web page before the request reaches the API. Nothing was done, so asking again is safe.
  for (let again = 0; again < 3 && res.headers.get("content-type")?.includes("text/html"); again++) {
    await wait(RETRY_MS);
    res = await ask();
  }
  return { status: res.status, json: ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown> };
}
const api = (h: Hosting, path: string, body?: object) => call(h.key, h.team, path, body);

const looksRight = (key: string) => /^[A-Za-z0-9_-]{20,200}$/.test(key);
const NO_VAULT = "Keys can't be stored on this deployment (CONNECTIONS_KEY_SECRET isn't set).";
const save = (app: AppId, key: string, project: string, team: string | null, actor: string) => saveKey(app, { sealed: seal(ref(app), Buffer.from(key)), last4: key.slice(-4), project, team }, actor);

/** Takes a key from an app's own project. It must open the project behind the app's live address, and only that one. */
export async function handOver(app: AppId, team: string, raw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = raw.trim();
  if (!looksRight(key)) return { ok: false, error: "That doesn't look like a key." };
  if (!vaultReady()) return { ok: false, error: NO_VAULT };
  const { status, json } = await call(key, team, `/v4/aliases/${HOSTS[app]}`);
  if (status >= 500) return { ok: false, error: `The check failed: Vercel answered ${status} about the live address. Try again.` };
  if (status !== 200 || typeof json.projectId !== "string") return { ok: false, error: `That key can't reach the project behind ${HOSTS[app]}.` };
  // A key for a whole account can describe itself and names no project. One that may not ask is a limited one.
  // Asked without the team: with it, Vercel answers 400 to every key.
  const self = await call(key, null, "/v5/user/tokens/current");
  if (self.status === 429 || self.status >= 500) return { ok: false, error: `The check failed: Vercel answered ${self.status} about the key itself. Try again.` };
  if (self.status === 200 && (self.json.token as { projectId?: unknown } | undefined)?.projectId !== json.projectId) return { ok: false, error: "That key isn't limited to this one project. Make it with the project's id." };
  try {
    await save(app, key, json.projectId, team, "The app's own project");
  } catch {
    return { ok: false, error: "The key is right, but saving it failed. Try again." };
  }
  return { ok: true };
}

/** Checks a pasted key against the app's live address, works out its project, and stores it encrypted. */
export async function connect(app: AppId, raw: string, actor: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const key = raw.trim();
  if (!looksRight(key)) return { ok: false, error: "That doesn't look like a key. Copy it again, without spaces." };
  if (!vaultReady()) return { ok: false, error: NO_VAULT };
  // A key limited to one project may not list teams, and doesn't need one named.
  const teams = await call(key, null, "/v2/teams?limit=50");
  const ids = ((teams.json.teams ?? []) as { id: string }[]).map((t) => t.id);
  for (const team of [...ids, null]) {
    const { status, json } = await call(key, team, `/v4/aliases/${HOSTS[app]}`);
    if (status !== 200 || typeof json.projectId !== "string") continue;
    await save(app, key, json.projectId, team, actor);
    return { ok: true };
  }
  return { ok: false, error: `Vercel refused that key, or it can't reach the project behind ${HOSTS[app]}. Make it in the Vercel account that owns the app.` };
}

type Deployment = { uid: string };

const liveId = async (h: Hosting) => (await api(h, `/v4/aliases/${HOSTS[h.app]}`)).json.deploymentId;
async function built(h: Hosting, sha: string): Promise<Deployment[]> {
  const { status, json } = await api(h, `/v6/deployments?projectId=${h.project}&target=production&state=READY&sha=${sha}&limit=10`);
  if (status === 401 || status === 403) throw new Error("Vercel refused the hosting key. It may have run out: they last a year. The app's own project can hand over a new one.");
  if (status !== 200) throw new Error(`Vercel answered ${status} when asked for its versions.`);
  return (json.deployments ?? []) as Deployment[];
}

async function becomes(h: Hosting, uid: string, seconds: number): Promise<boolean> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(1500)) if ((await liveId(h)) === uid) return true;
  return false;
}

/** Puts a version that is built and waiting on the live address. True when it is there. */
export async function promote(h: Hosting, sha: string): Promise<boolean> {
  const [d] = await built(h, sha);
  if (!d) return false;
  if ((await liveId(h)) === d.uid) return true;
  const { status } = await api(h, `/v10/projects/${h.project}/promote/${d.uid}`, {});
  return status < 300 && becomes(h, d.uid, 45);
}

/** Builds a version again from the same code, for production. Null when that couldn't be started. */
export async function rebuild(h: Hosting, sha: string): Promise<string | null> {
  const [d] = await built(h, sha);
  if (!d) return null;
  const { json: info } = await api(h, `/v9/projects/${h.project}`);
  const { status, json } = await api(h, "/v13/deployments?forceNew=1", { name: info.name, project: h.project, target: "production", deploymentId: d.uid });
  return status < 300 && typeof json.id === "string" ? json.id : null;
}

/**
 * Goes back to a version that was live before. The one before the current switches in seconds. The free
 * plan keeps only that one ready, so an older one is built again from the same code first (a few minutes).
 */
export async function switchTo(h: Hosting, sha: string): Promise<{ ok: true; instant: boolean } | { ok: false; why: string }> {
  const list = await built(h, sha);
  const now = await liveId(h);
  if (list.some((d) => d.uid === now)) return { ok: true, instant: true };
  for (const d of list) {
    const { status } = await api(h, `/v1/projects/${h.project}/rollback/${d.uid}`, {});
    if (status < 300) return (await becomes(h, d.uid, 60)) ? { ok: true, instant: true } : { ok: false, why: "Vercel accepted the rollback but didn't switch the site." };
    if (status === 401) return { ok: false, why: "Vercel refused the hosting key. Save a new one." };
    if (status === 409) return { ok: false, why: "Vercel is still busy with another switch. Try again in three minutes." };
  }
  if (!list.length) return { ok: false, why: "Vercel no longer has that version." };
  const uid = await rebuild(h, sha);
  if (!uid) return { ok: false, why: "Vercel couldn't build that version again." };
  for (const end = Date.now() + 200_000; Date.now() < end; await wait(4000)) {
    const state = (await api(h, `/v13/deployments/${uid}`)).json.readyState;
    if (state === "ERROR" || state === "CANCELED") return { ok: false, why: "Building that version again failed." };
    if (state !== "READY") continue;
    if ((await liveId(h)) !== uid) await api(h, `/v10/projects/${h.project}/promote/${uid}`, {});
    return (await becomes(h, uid, 45)) ? { ok: true, instant: false } : { ok: false, why: "It was built again, but Vercel didn't switch the site to it." };
  }
  return { ok: false, why: "Building that version again took too long." };
}

/** The version an app's live address says it is, or nothing. */
export async function liveVersion(app: AppId): Promise<string | undefined> {
  const res = await fetch(`https://${HOSTS[app]}${VERSION_PATHS[app] ?? "/api/version"}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const { version } = (await res.json()) as { version?: unknown };
  return typeof version === "string" && version.length >= 7 ? version : undefined;
}

/** The portal's own short check of an app's live address: it opens, and it shows the version it should. Asks for up to half a minute, because a switch takes a moment to reach every visitor. */
export async function probe(app: AppId, sha: string, tries = 6): Promise<Suite> {
  const site = `https://${HOSTS[app]}`;
  const get = (path: string) => fetch(site + path, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const started = Date.now();
  for (let i = 1; ; i++) {
    const page = await get("/").then((r) => (r.ok ? "" : `It answered ${r.status}.`), () => "It didn't answer.");
    const version = await liveVersion(app).catch(() => undefined);
    const wrong = !version ? "It doesn't say which version it is." : sha.startsWith(version) ? "" : `It shows ${version}.`;
    const problems = [...(page ? [{ title: "The live site opens", error: page }] : []), ...(wrong ? [{ title: "The live site shows the right version", error: wrong }] : [])];
    if (!problems.length || i >= tries) return { name: "Live site, by the portal", passed: 2 - problems.length, failed: problems.length, flaky: 0, notRun: 0, seconds: Math.round((Date.now() - started) / 1000), problems };
    await wait(5000);
  }
}
