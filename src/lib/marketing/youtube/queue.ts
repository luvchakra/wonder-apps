import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { seal, unseal } from "@/lib/connections/vault";
import { readUploadRecords, saveUploadRecord, UPLOADS, type Marketing } from "../store";
import { channelId, openKept, sealKept, SERVER, type Kept } from "./connect";
import { gaps, type Row } from "./list";
import { replan } from "./plan";

/**
 * The videos of the linked Google Drive folders, which the server uploads by itself (folder.ts reads the folder, run.ts
 * uploads). One record per video in private.marketing_records, its id made from the channel and the file's content. Every
 * save names the version it was based on. Google's permissions, the reader's key and the addresses of begun uploads are
 * encrypted in `sealed`, which the database keeps out of its history.
 */
const answer = z.enum(["", "yes", "no"]);
const words = { title: z.string().max(300), description: z.string().max(6000), tags: z.string().max(1000), category: z.string().max(4), playlist: z.string().max(200), day: z.string().max(10), time: z.string().max(5), hold: z.boolean(), kids: answer, ai: answer, again: z.boolean() };
const gone = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? undefined);
const lang = z.string().regex(/^[a-z]{2}$/);
const part = gone(z.union([z.literal(true), z.string().max(400)]));
/** A record holds at most 40,000 bytes. */
export const TYPED_BYTES = 15_000;
const typedText = z.string().refine((t) => Buffer.byteLength(t) <= TYPED_BYTES, "These subtitles are too long to edit here. Change the file in Google Drive.");
const stored = z.object({
  ...words,
  channel: z.string(), print: z.string(),
  file: z.object({ name: z.string(), size: z.number().int().positive() }),
  drive: z.object({ id: z.string(), type: z.string(), check: z.string() }),
  picture: gone(z.object({ name: z.string(), drive: z.string() })),
  subtitles: gone(z.object({ name: z.string(), drive: gone(z.string()), text: gone(z.string()), lang })),
  sent: gone(z.object({ picture: part, subtitles: part, playlist: part })),
  videoId: gone(z.string()), problem: gone(z.string().max(500)),
  found: gone(z.object({ id: z.string(), title: z.string(), same: z.enum(["file", "title"]) })),
  now: gone(z.boolean()), slot: gone(z.boolean()), held: gone(z.boolean()), live: gone(z.boolean()), late: gone(z.number()), skip: gone(z.boolean()), own: gone(z.array(z.string())),
  /** When it was first seen in the folder, and whether the founder was told that something is missing. */
  at: z.number(), told: gone(z.boolean()),
  /** Its name and folder, and which other files its details came from. */
  from: z.object({ place: z.string(), parts: z.string() }),
  /** Came later than the first records, and never a reason for one not to open. */
  shape: gone(z.object({ width: gone(z.number()), height: gone(z.number()), ms: gone(z.number()) })).catch(undefined),
  /** The extras wait for a limit and are tried again. */
  retry: gone(z.boolean()),
  /** When the upload was begun; its address is in `sealed`. */
  begun: gone(z.number()), sealed: gone(z.string()), removed: gone(z.boolean()),
});
export type Item = Row & { id: string; version: number; drive: NonNullable<Row["drive"]>; at: number; told?: boolean; retry?: boolean; from: { place: string; parts: string } };

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const settings = { times: z.array(clock).min(1).max(8), kids: answer, ai: answer };
const folder = z.object({
  channel: z.string(), id: z.string(), name: z.string(),
  /** Where videos go once they are public, or "" when they stay where they are. */
  live: z.string().default(""), paused: z.boolean(), ...settings,
  /** When it was last read, zips that were read already, and files that couldn't be used. */
  read: z.number().default(0), zips: z.array(z.string()).default([]), notes: z.array(z.string()).default([]),
});
export type Folder = z.infer<typeof folder>;

const run = z.object({
  /** Someone is uploading until then. */
  until: z.number().default(0),
  /** Only reading the folder, for a page that was opened. */
  reading: z.boolean().default(false),
  at: z.number().default(0),
  /** Per channel: when it may be tried again, and since how many runs nothing answered. */
  hold: z.record(z.string(), z.number()).default({}),
  problem: z.record(z.string(), z.string()).default({}),
  away: z.record(z.string(), z.number()).default({}),
});
export type Run = z.infer<typeof run>;
const claims = z.object({ list: z.array(z.object({ channel: z.string(), size: z.number(), at: z.number() })).default([]) });
/** As long as YouTube keeps a begun upload. */
const CLAIM_MS = 7 * 86_400_000;

type Shared = "link" | "run" | "claims" | "folders";
export type Queue = {
  m: Marketing; items: Item[]; link: Kept; run: Run; folders: Folder[]; claims: z.infer<typeof claims>["list"];
  /** Records of videos that left the folder before they went up. */
  left: Map<string, number>;
  versions: Record<Shared, number>;
};

export const itemId = (channel: string, check: string) => `v-${createHash("sha256").update(`${channel}:${check}`).digest("hex").slice(0, 24)}`;
const itemRef = (id: string) => `youtube-upload-item:${id}`;

export async function readQueue(): Promise<Queue> {
  const { m, records } = await readUploadRecords();
  const of = (id: string) => records.find((r) => r.id === UPLOADS + id);
  const left = new Map<string, number>();
  const items = records.filter((r) => r.id.startsWith(`${UPLOADS}v-`)).flatMap((r): Item[] => {
    const id = r.id.slice(UPLOADS.length);
    const ok = stored.safeParse(r.data);
    // Reading on without it could send it twice.
    if (!ok.success) throw new Error("A video's record doesn't fit its shape");
    const { begun, sealed, removed, ...row } = ok.data;
    if (removed) { left.set(id, r.version); return []; }
    const url = sealed ? unseal(itemRef(id), sealed)?.toString("utf8") : undefined;
    return [{ ...row, key: `${row.channel}:${id}`, id, version: r.version, ...(begun ? { upload: { url: url ?? "", at: begun } } : {}) }];
  });
  const [link, r, c, f] = [of("link"), of("run"), of("claims"), of("folders")];
  const list = claims.safeParse(c?.data ?? {});
  const folders = z.object({ list: z.array(folder).default([]) }).safeParse(f?.data ?? {});
  // Claims and folders that can't be read must stop an upload, not allow it.
  if (!list.success || !folders.success) throw new Error("The list of begun uploads or of folders can't be read");
  const state = run.safeParse(r?.data ?? {});
  return {
    m, items: items.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })), left,
    link: openKept(typeof link?.data.sealed === "string" ? link.data.sealed : undefined, SERVER),
    run: state.success ? state.data : run.parse({}),
    claims: list.data.list, folders: folders.data.list,
    versions: { link: link?.version ?? 0, run: r?.version ?? 0, claims: c?.version ?? 0, folders: f?.version ?? 0 },
  };
}

export type Patch = { [K in keyof Item]?: Item[K] | null } & { removed?: boolean };
/** What a change of a video looks like in the database: nothing is undefined, and an upload's address is encrypted. */
function toStored(id: string, p: Patch): object {
  const out: Record<string, unknown> = Object.fromEntries(Object.entries(p).filter(([k]) => !["upload", "id", "version", "key"].includes(k)).map(([k, v]) => [k, v === undefined ? null : v]));
  if ("upload" in p) Object.assign(out, p.upload ? { begun: p.upload.at, sealed: seal(itemRef(id), Buffer.from(p.upload.url)) } : { begun: null, sealed: null });
  return out;
}
export const saveItem = (i: Pick<Item, "id" | "version">, patch: Patch, actor: string) => saveUploadRecord(i.id, toStored(i.id, patch), i.version, actor);

/** Changes one of the shared records, trying again when somebody else was faster. `next` gives null to leave it. */
async function change(pick: Shared, next: (q: Queue) => object | null, actor: string): Promise<boolean> {
  for (let n = 0; n < 6; n++) {
    const q = await readQueue();
    const patch = next(q);
    if (!patch) return false;
    if (await saveUploadRecord(pick, patch, q.versions[pick], actor)) return true;
  }
  throw new Error(`The ${pick} record keeps changing`);
}
export const saveRun = (next: (q: Queue) => Partial<Run> | null, actor = "automatic") => change("run", next, actor);
export const saveLink = (next: (k: Kept) => Kept, actor: string) => change("link", (q) => ({ sealed: sealKept(next(q.link), SERVER), since: new Date().toISOString() }), actor);
/** One folder a channel. `next` gets what is linked now and gives what should be, or null for none. */
export const saveFolder = (channel: string, next: (f: Folder | undefined) => Folder | null, actor: string) =>
  change("folders", (q) => { const f = next(q.folders.find((x) => x.channel === channel)); return { list: [...q.folders.filter((x) => x.channel !== channel), ...(f ? [f] : [])] }; }, actor);

/** Runs `go` over the list, a few at a time. */
export async function each<T, R>(list: T[], go: (x: T) => Promise<R>, wide = 8): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += wide) out.push(...(await Promise.all(list.slice(i, i + wide).map(go))));
  return out;
}

/** Brings a channel's timetable up to date. What somebody changes meanwhile is theirs; the next round sees it. */
export async function settle(channel: string, actor: string, now: number): Promise<void> {
  const q = await readQueue();
  const f = q.folders.find((x) => x.channel === channel);
  if (!f) return;
  const rows = q.items.filter((i) => i.channel === channel);
  const next = replan(rows, f.times, now);
  await each(rows.filter((i) => next.has(i.key)), (i) => saveItem(i, next.get(i.key)!, actor));
}

/* The founder's changes ---------------------------------------------------------------------- */
const one = { id: z.string().regex(/^v-[0-9a-f]{24}$/), version: z.number().int().positive() };
/** A file in the folder: its id, and for one in a zip its name there. */
const place = z.string().regex(/^[\w-]{10,120}(![^\u0000-\u001f]{1,300})?$/);
export const patchShape = z.strictObject({
  ...words,
  picture: z.object({ name: z.string().max(200), drive: place }).nullable(),
  subtitles: z.object({ name: z.string().max(200), drive: place.optional(), text: typedText.optional(), lang }).refine((s) => !!s.drive !== (s.text !== undefined)).nullable(),
}).partial();
const size = z.number().int().positive();
export const order = z.discriminatedUnion("action", [
  /** The helper account's key file, as Google gave it. */
  z.object({ action: z.literal("reader"), file: z.string().max(10_000) }),
  z.object({ action: z.literal("link"), channel: channelId, folder: z.string().trim().max(500), ...settings }),
  z.object({ action: z.literal("settings"), channel: channelId, ...settings }),
  z.object({ action: z.literal("pause"), channel: channelId, paused: z.boolean() }),
  z.object({ action: z.literal("unlink"), channel: channelId }),
  z.object({ action: z.literal("look"), channel: channelId }),
  /** The page was opened: only reads the folder, where "look" also starts what is due. */
  z.object({ action: z.literal("read"), channel: channelId }),
  z.object({ action: z.literal("save"), ...one, patch: patchShape }),
  /** Upload now, whatever the timetable says; or, for one that is on YouTube already and waits there, public now. */
  z.object({ action: z.literal("now"), ...one }),
  z.object({ action: z.literal("wait"), ...one }),
  z.object({ action: z.literal("skip"), ...one, skip: z.boolean() }),
  z.object({ action: z.literal("extras"), ...one }),
  /** The page's own uploads, from the PC: asked before a file is begun, and given back when it is off that list. */
  z.object({ action: z.literal("claim"), channel: z.string(), size }),
  z.object({ action: z.literal("release"), channel: z.string(), size }),
]);
export type Order = z.infer<typeof order>;
export type Done = { ok: true; note?: string } | { ok: false; status: number; error: string };
export const no = (status: number, error: string): Done => ({ ok: false, status, error });
export const STALE = "This video was changed somewhere else, or its upload has just begun. It is shown as it is now.";

/** Whether the page in the founder's browser has begun this file. */
export const claimed = (q: Queue, i: Item, now: number) => q.claims.some((c) => c.channel === i.channel && c.size === i.file.size && now - c.at < CLAIM_MS);
export const working = (r: Run, now: number) => r.until > now;

/** Everything that needs only the database. What needs Google is in run.ts. */
export async function apply(o: Extract<Order, { action: "settings" | "pause" | "unlink" | "look" | "save" | "now" | "wait" | "skip" | "extras" | "claim" | "release" }>, actor: string, now = Date.now()): Promise<Done> {
  if (o.action === "claim") {
    const live = (x: { at: number }) => now - x.at < CLAIM_MS;
    const mine = (x: { channel: string; size: number }) => x.channel === o.channel && x.size === o.size;
    // Written down first and looked up after, as the server does with its own list: of two at the same moment at most one goes on.
    await change("claims", (q) => ({ list: [...q.claims.filter((x) => live(x) && !mine(x)), { channel: o.channel, size: o.size, at: now }].slice(-500) }), actor);
    if (!(await readQueue()).items.some((i) => mine({ channel: i.channel, size: i.file.size }) && !i.skip && !i.videoId)) return { ok: true };
    await change("claims", (q) => ({ list: q.claims.filter((x) => !mine(x)) }), actor);
    return no(409, "This file is in your Google Drive folder and goes up from there");
  }
  if (o.action === "release") {
    await change("claims", (q) => (q.claims.some((x) => x.channel === o.channel && x.size === o.size) ? { list: q.claims.filter((x) => x.channel !== o.channel || x.size !== o.size) } : null), actor);
    return { ok: true };
  }
  if (o.action === "unlink") {
    await saveFolder(o.channel, () => null, actor);
    return { ok: true };
  }
  if (o.action === "settings" || o.action === "pause" || o.action === "look") {
    if (!(await readQueue()).folders.some((f) => f.channel === o.channel)) return no(409, "No folder is linked to this channel.");
    if (o.action === "pause") await saveFolder(o.channel, (f) => f ? { ...f, paused: o.paused } : null, actor);
    if (o.action === "settings") {
      // The answers for all apply to files that are in the folder already, so their zips are read again too.
      await saveFolder(o.channel, (f) => f ? { ...f, times: [...new Set(o.times)].sort(), kids: o.kids, ai: o.ai, zips: [] } : null, actor);
      await settle(o.channel, actor, now);
    }
    if ((await readQueue()).run.problem[o.channel]) await saveRun((x) => ({ problem: { ...x.run.problem, [o.channel]: "" } }), actor);
    return { ok: true };
  }

  const q = await readQueue();
  const i = q.items.find((x) => x.id === o.id);
  if (!i || i.version !== o.version) return no(409, STALE);
  const put = async (p: Patch) => {
    if (!(await saveItem(i, p, actor))) return no(409, STALE);
    await settle(i.channel, actor, now);
    return { ok: true } as Done;
  };
  if (o.action === "extras") return i.videoId ? put({ sent: { picture: i.sent?.picture === true || undefined, subtitles: i.sent?.subtitles === true || undefined, playlist: i.sent?.playlist === true || undefined }, retry: true }) : no(409, STALE);
  if (i.videoId) return no(409, "This video is on YouTube already.");
  if (i.upload) return no(409, "This video is being uploaded right now. Look again in a few minutes.");
  if (o.action === "skip") return put({ skip: o.skip, now: null, problem: null, ...(o.skip ? {} : { found: null }), ...(i.slot ? { day: "", time: "", slot: null } : {}) });
  if (o.action === "wait") return put({ now: null });
  if (o.action === "now") {
    const why = gaps(i);
    if (i.skip) return no(409, STALE);
    if (why.length) return no(409, `${why.join(". ")}.`);
    if (claimed(q, i, now)) return no(409, "This file was begun from your PC. Finish it there, or remove it from that list.");
    // The wait after a limit is only a guess, so a press tries at once.
    if ((q.run.hold[i.channel] ?? 0) > now) await saveRun((x) => ({ hold: { ...x.run.hold, [i.channel]: 0 } }), actor);
    return put({ now: true, hold: false, problem: null });
  }
  return put(edited(i, o.patch));
}

/** A change made on the page: from then on the files in the folder no longer change it. */
export function edited(i: Item, patch: z.infer<typeof patchShape>): Patch {
  const p: Patch = { ...patch, problem: null, own: [...new Set([...(i.own ?? []), ...Object.keys(patch).filter((k) => k !== "again")])] };
  if ("day" in patch || "time" in patch) {
    const [day, time] = [patch.day ?? i.day, patch.time ?? i.time];
    // Emptied: back to the next free posting time.
    Object.assign(p, day || time ? { day, time, slot: null, late: null, own: [...new Set([...p.own!, "day", "time"])] } : { slot: null, late: null, own: p.own!.filter((k) => k !== "day" && k !== "time") });
  }
  if ("title" in patch && patch.title !== i.title && i.found?.same === "title") p.found = null;
  return p;
}
