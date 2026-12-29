import "server-only";
import { cache } from "react";
import { randomBytes } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { seal, unseal, vaultReady } from "@/lib/connections/vault";
import { dashboardConfig } from "@/lib/dashboard/config";
import { addDays, zonedDate } from "@/lib/dashboard/window";
import type { AppMembers } from "./members";
import { readMembers } from "./members-store";
import { findChannelId, instagramName, readChannel, ReadProblem, renewInstagram, tryYoutubeKey, type Post, type Reading, type Totals } from "./read";
import { account as accountShape, activity as activityShape, APPS, controls as controlsShape, defaultAccount, defaultControls, parseChannel, plan as planShape, PLATFORMS, settledStatus, UNLIMITED, type Account, type Activity, type AppId, type Change, type Controls, type Platform } from "./schema";

/**
 * Marketing rules, channels, activities and numbers (private.marketing_*, migration 0018). Server
 * only, with PROGRESS_WRITE_KEY; callers check the dashboard session first. Keys never leave the server.
 */
export type StoredAccount = Account & { app: AppId; platform: Platform; version: number; keyed: boolean };
export type StoredActivity = Activity & { id: string; version: number };
export type Day = { app: AppId; platform: Platform; day: string; data: Totals };
export type StoredPost = Post & { app: AppId; platform: Platform; readAt: string };
export type LastReading = { app: AppId; platform: Platform; at: string; ok_at: string | null; problem: string | null };
export type Marketing = {
  state: "ok" | "no_key" | "not_set_up" | "error";
  controls: Controls & { version: number };
  /** The overall plan; empty text until one is written. */
  plan: { text: string; version: number };
  accounts: StoredAccount[];
  activities: StoredActivity[];
  days: Day[];
  posts: StoredPost[];
  readings: LastReading[];
  members: AppMembers[];
  unreadable: number;
};
/** Videos the server uploads (youtube/queue.ts) live beside the activities: that table takes this name without a change to the database. */
export const UPLOADS = "activity-upload-";
type Row = { id: string; data: Record<string, unknown>; version: number; updated_at: string };
type Raw = { records: Row[]; days: Day[]; posts: { app: AppId; platform: Platform; post_id: string; data: Omit<Post, "id">; at: string }[]; readings: LastReading[] };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const missing = (e: unknown) => e instanceof Error && e.message.includes("PGRST202");
const keyId = (app: AppId, p: Platform) => (p === "youtube" ? "key-youtube" : `key-instagram-${app}`);
const readRaw = () => restRpc<Raw>("marketing_read", { write_key: writeKey() });

/** A record that doesn't fit is counted and left out. Broken rules fall back to "everything paused", never to "allowed". */
export function shape(raw: Raw): Omit<Marketing, "state"> {
  let unreadable = 0;
  const byId = new Map(raw.records.map((r) => [r.id, r]));
  const c = byId.get("controls");
  const rules = c ? controlsShape.safeParse(c.data) : null;
  if (rules && !rules.success) unreadable++;
  const controls = { ...(rules?.success ? rules.data : { ...defaultControls, paused: !!c }), version: c?.version ?? 0 };
  const p = byId.get("plan");
  const written = p ? planShape.safeParse(p.data) : null;
  if (written && !written.success) unreadable++;
  const plan = { text: written?.success ? written.data.text : "", version: p?.version ?? 0 };
  const accounts = APPS.flatMap((a) =>
    (Object.keys(PLATFORMS) as Platform[]).map((platform): StoredAccount => {
      const r = byId.get(`account-${platform}-${a.id}`);
      const ok = r ? accountShape.safeParse(r.data) : null;
      if (ok && !ok.success) unreadable++;
      return { ...(ok?.success ? ok.data : defaultAccount(a.id)), app: a.id, platform, version: r?.version ?? 0, keyed: byId.has(keyId(a.id, platform)) };
    }),
  );
  const activities: StoredActivity[] = [];
  for (const r of raw.records.filter((x) => x.id.startsWith("activity-") && !x.id.startsWith(UPLOADS))) {
    const ok = activityShape.safeParse(r.data);
    if (ok.success) activities.push({ ...ok.data, id: r.id.slice("activity-".length), version: r.version });
    else unreadable++;
  }
  if (unreadable) console.error(`[marketing] ${unreadable} records don't fit their shape`);
  const posts = raw.posts.map((p) => ({ ...p.data, id: p.post_id, app: p.app, platform: p.platform, readAt: p.at }));
  return { controls, plan, accounts, activities, days: raw.days.map(({ app, platform, day, data }) => ({ app, platform, day, data })), posts, readings: raw.readings, members: [], unreadable };
}

/** The rules and every upload record in one read. Throws when the database doesn't answer: then nothing may be uploaded. */
export async function readUploadRecords(): Promise<{ m: Marketing; records: Row[] }> {
  if (!writeKey()) throw new Error("PROGRESS_WRITE_KEY isn't set");
  const raw = await readRaw();
  return { m: { state: "ok", ...shape(raw) }, records: raw.records.filter((r) => r.id.startsWith(UPLOADS)) };
}
/** The new version, or null when the record isn't at `version` any more. */
export const saveUploadRecord = (id: string, patch: object, version: number, actor: string) =>
  restRpc<number | null>("marketing_save", { write_key: writeKey(), p_id: `${UPLOADS}${id}`, p_patch: patch, p_version: version, p_actor: actor });

/** The same read, once per page: what needs the founder and the tiles share it. */
export const readMarketingOnce = cache(() => readMarketing());

/** Never throws: a problem comes back as a state. */
export async function readMarketing(): Promise<Marketing> {
  const none = (state: Marketing["state"]): Marketing => ({ state, ...shape({ records: [], days: [], posts: [], readings: [] }) });
  if (!writeKey()) return none("no_key");
  try {
    const [raw, members] = await Promise.all([readRaw(), readMembers()]);
    return { state: "ok", ...shape(raw), members };
  } catch (e) {
    if (missing(e)) return none("not_set_up");
    console.error("[marketing] read failed");
    return none("error");
  }
}

export type Saved = { ok: true; note?: string } | { ok: false; status: number; error: string };
const no = (status: number, error: string): Saved => ({ ok: false, status, error });
const STALE = "This was changed somewhere else since you opened it. Copy anything you typed, then reload.";

async function save(id: string, patch: object, version: number, actor: string): Promise<Saved> {
  const v = await restRpc<number | null>("marketing_save", { write_key: writeKey(), p_id: id, p_patch: patch, p_version: version, p_actor: actor });
  return v ? { ok: true } : no(409, STALE);
}

async function saveAccount(c: Extract<Change, { action: "account" }>, actor: string): Promise<Saved> {
  const { link, ...rest } = c.account;
  const before = shape(await readRaw()).accounts.find((a) => a.app === c.app && a.platform === c.platform)!;
  let channel = { url: "", handle: "", channelId: "" };
  if (link) {
    const found = parseChannel(c.platform, link);
    if (!found) return no(400, c.platform === "youtube" ? "Paste the channel's link, or its name starting with @." : "Paste the profile's link, or its name.");
    channel = { url: found.url, handle: found.handle, channelId: found.channelId };
    if (c.platform === "youtube" && !channel.channelId) {
      const id = before.url === found.url && before.channelId ? before.channelId : await findChannelId(found.handle);
      if (!id) return no(400, "YouTube has no channel with that name. Nothing was saved.");
      channel.channelId = id;
    }
    if (c.platform === "youtube" && !channel.handle && before.channelId === channel.channelId) channel.handle = before.handle;
  } else if (rest.mode === "on") return no(400, "Add the channel's link before turning it on.");
  return save(`account-${c.platform}-${c.app}`, { ...rest, ...channel }, c.version, actor);
}

async function saveKey(c: Extract<Change, { action: "key" }>, actor: string): Promise<Saved> {
  if (!vaultReady()) return no(503, "Keys can't be stored safely on this deployment. Nothing was saved.");
  const raw = await readRaw();
  if (c.platform === "youtube") await tryYoutubeKey(c.key);
  else {
    const acc = shape(raw).accounts.find((a) => a.app === c.app && a.platform === "instagram")!;
    if (!acc.handle) return no(400, "Save the Instagram profile's link first.");
    const name = await instagramName(c.key);
    if (name !== acc.handle) return no(400, `That key belongs to @${name || "another profile"}, not to @${acc.handle}. Nothing was saved.`);
  }
  const id = keyId(c.app, c.platform);
  return save(id, { sealed: seal(`marketing:${id}`, Buffer.from(c.key)), since: new Date().toISOString() }, raw.records.find((r) => r.id === id)?.version ?? 0, actor);
}

/** Everything of one channel that is still to go out, moved by whole days. Refused when anything would land in the past. */
export function moved(all: StoredActivity[], app: AppId, platform: Platform, days: number, today: string): { a: StoredActivity; day: string }[] | null {
  const l = all.filter((a) => a.app === app && a.platform === platform && a.day && (a.status === "planned" || a.status === "approved")).map((a) => ({ a, day: addDays(a.day, days) }));
  return l.some((x) => x.day < today) ? null : l;
}

async function shift(c: Extract<Change, { action: "shift" }>, actor: string): Promise<Saved> {
  const l = moved(shape(await readRaw()).activities, c.app, c.platform, c.days, zonedDate(new Date(), dashboardConfig.timeZone()));
  if (!l) return no(400, "That would put something in the past. Nothing was moved.");
  if (!l.length) return no(400, "Nothing is planned there.");
  let done = 0;
  for (const { a, day } of l) {
    const r = await save(`activity-${a.id}`, { day }, a.version, actor).catch(() => null);
    if (!r?.ok) return no(409, `Only ${done} of ${l.length} were moved. Reload and check the dates.`);
    done++;
  }
  return { ok: true, note: `Moved ${done} ${done === 1 ? "activity" : "activities"}.` };
}

/** Applies one change from the pages. A database that doesn't answer comes back as an error, never as "saved". */
export async function apply(c: Exclude<Change, { action: "collect" }>, actor: string): Promise<Saved> {
  if (!writeKey()) return no(503, "Saving isn't available on this deployment.");
  try {
    switch (c.action) {
      case "controls":
        return await save("controls", c.controls, c.version, actor);
      case "pause":
        return await save("controls", c.version ? { paused: c.paused } : { ...defaultControls, paused: c.paused }, c.version, actor);
      case "plan":
        return await save("plan", c.plan, c.version, actor);
      case "shift":
        return await shift(c, actor);
      case "mode":
        if (c.mode === "on" && !shape(await readRaw()).accounts.some((a) => a.app === c.app && a.platform === c.platform && a.url)) return no(400, "Add the channel's link before turning it on.");
        return await save(`account-${c.platform}-${c.app}`, { mode: c.mode }, c.version, actor);
      case "account":
        return await saveAccount(c, actor);
      case "key":
        return await saveKey(c, actor);
      case "activity": {
        if (!c.id) {
          const status = settledStatus(c.activity, null);
          return await save(`activity-${randomBytes(5).toString("hex")}`, { ...c.activity, status }, 0, actor);
        }
        const before = shape(await readRaw()).activities.find((a) => a.id === c.id);
        if (!before || before.version !== c.version) return no(409, STALE);
        const status = settledStatus(c.activity, before);
        const r = await save(`activity-${c.id}`, { ...c.activity, status }, c.version, actor);
        return r.ok && c.activity.status === "approved" && status !== "approved" ? { ok: true, note: "Saved. The wording changed, so it needs your approval again." } : r;
      }
      case "approve": {
        const before = shape(await readRaw()).activities.find((a) => a.id === c.id);
        if (!before || before.version !== c.version) return no(409, STALE);
        if (before.status !== "planned") return no(400, "Only a planned activity can be approved.");
        if (!before.text && !UNLIMITED.has(before.kind)) return no(400, "Add the exact wording first, then approve it.");
        return await save(`activity-${c.id}`, { status: "approved" }, c.version, actor);
      }
    }
  } catch (e) {
    if (e instanceof ReadProblem) return no(400, `${e.message} Nothing was saved.`);
    console.error(`[marketing] ${c.action} failed`);
    return no(502, "The database didn't save that. Try again.");
  }
}

/** Totals over every post ever read: the feed and Instagram give only the newest ones each time. */
export function withKnown(r: Reading, known: Post[]): Reading {
  const all = new Map(known.map((p) => [p.id, p]));
  for (const p of r.posts) all.set(p.id, p);
  const total = (k: "views" | "likes" | "comments") => {
    const l = [...all.values()].flatMap((p) => p[k] ?? []);
    return l.length ? l.reduce((s, v) => s + v, 0) : null;
  };
  return { posts: r.posts, totals: { ...r.totals, views: total("views"), likes: total("likes"), comments: total("comments") } };
}

const RENEW_AFTER = 7 * 86_400_000;
export type Collected = { ok: boolean; read: number; problems: string[] };

/** Reads every channel that has a link and stores today's numbers. One failing channel never stops the others. */
export async function collectMarketing(): Promise<Collected> {
  if (!writeKey()) return { ok: false, read: 0, problems: ["Reading isn't available on this deployment."] };
  let raw: Raw;
  try {
    raw = await readRaw();
  } catch (e) {
    return missing(e) ? { ok: true, read: 0, problems: [] } : { ok: false, read: 0, problems: ["The database didn't answer."] };
  }
  const s = shape(raw);
  const day = zonedDate(new Date(), dashboardConfig.timeZone());
  const store = (a: StoredAccount, r: Reading | null, problem: string | null) =>
    restRpc("marketing_store", { write_key: writeKey(), p_app: a.app, p_platform: a.platform, p_day: day, p_totals: r?.totals ?? {}, p_posts: r?.posts ?? [], p_problem: problem });

  const results = await Promise.all(
    s.accounts.filter((a) => a.url).map(async (a): Promise<string | boolean> => {
      const name = `${APPS.find((x) => x.id === a.app)!.name} on ${PLATFORMS[a.platform]}`;
      try {
        const id = keyId(a.app, a.platform);
        const row = raw.records.find((r) => r.id === id);
        let key = row ? (unseal(`marketing:${id}`, String(row.data.sealed))?.toString("utf8") ?? null) : null;
        if (row && !key) throw new ReadProblem("The saved key can't be opened any more. Enter it again.");
        if (key && row && a.platform === "instagram" && Date.now() - Date.parse(String(row.data.since)) > RENEW_AFTER) {
          const fresh = await renewInstagram(key);
          if (fresh) {
            await save(id, { sealed: seal(`marketing:${id}`, Buffer.from(fresh)), since: new Date().toISOString() }, row.version, "automatic");
            key = fresh;
          } else console.error("[marketing] an Instagram key wasn't renewed; trying again at the next reading");
        }
        let r = await readChannel(a.platform, a.channelId, key);
        if (!r) return false;
        if (r.totals.source === "feed" || a.platform === "instagram") r = withKnown(r, s.posts.filter((p) => p.app === a.app && p.platform === a.platform));
        await store(a, r, null);
        return true;
      } catch (e) {
        const problem = e instanceof ReadProblem ? e.message : "The numbers couldn't be stored.";
        console.error(`[marketing] ${a.platform}/${a.app}: ${problem}`);
        if (e instanceof ReadProblem) await store(a, null, problem).catch(() => null);
        return `${name}: ${problem}`;
      }
    }),
  );
  const problems = results.filter((r): r is string => typeof r === "string");
  return { ok: !problems.length, read: results.filter((r) => r === true).length, problems };
}

/** The scheduled reading: nothing when it is switched off, and it never throws. */
export async function collectIfOn(): Promise<Collected | null> {
  if (!writeKey()) return null;
  const m = await readMarketing();
  return m.state === "ok" && m.controls.collect ? collectMarketing().catch(() => ({ ok: false, read: 0, problems: ["The reading stopped."] })) : null;
}
