import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { seal, unseal } from "@/lib/connections/vault";
import { readUploadRecords, saveUploadRecord, UPLOADS, type Marketing } from "../store";
import { openKept, sealKept, SERVER, type Kept } from "./connect";
import { belongsTo, kindOf, missing, newRow, readText, subtitleLanguage, type Row } from "./list";

/**
 * The list of videos that the server uploads by itself, taken from Google Drive (run.ts does the work). One record per
 * video in private.marketing_records, its id made from the channel and the file's content, so the same file can't be on a
 * channel's list twice. Every save names the version it was based on. Google's permissions and the addresses of begun
 * uploads are encrypted in `sealed`, which the database keeps out of its history.
 */
const answer = z.enum(["", "yes", "no"]);
const words = { title: z.string().max(300), description: z.string().max(6000), tags: z.string().max(1000), category: z.string().max(4), playlist: z.string().max(200), day: z.string().max(10), time: z.string().max(5), hold: z.boolean(), kids: answer, ai: answer, again: z.boolean() };
const gone = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? undefined);
const lang = z.string().regex(/^[a-z]{2}$/);
const part = gone(z.union([z.literal(true), z.string().max(400)]));
const stored = z.object({
  ...words,
  channel: z.string(), print: z.string(),
  file: z.object({ name: z.string(), size: z.number().int().positive() }),
  drive: z.object({ id: z.string(), type: z.string(), check: z.string(), account: z.string() }),
  picture: gone(z.object({ name: z.string(), drive: z.string() })),
  subtitles: gone(z.object({ name: z.string(), drive: z.string(), lang })),
  sent: gone(z.object({ picture: part, subtitles: part, playlist: part })),
  videoId: gone(z.string()), problem: gone(z.string().max(500)), go: gone(z.boolean()),
  /** When the upload was begun; its address is in `sealed`. */
  begun: gone(z.number()), sealed: gone(z.string()), removed: gone(z.boolean()),
});
export type Item = Row & { id: string; version: number; drive: NonNullable<Row["drive"]> & { account: string } };

const run = z.object({
  /** Someone is uploading until then. */
  until: z.number().default(0),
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

export type Queue = { m: Marketing; items: Item[]; link: Kept; run: Run; claims: z.infer<typeof claims>["list"]; versions: { link: number; run: number; claims: number } };

export const itemId = (channel: string, check: string) => `v-${createHash("sha256").update(`${channel}:${check}`).digest("hex").slice(0, 24)}`;
const itemRef = (id: string) => `youtube-upload-item:${id}`;

export async function readQueue(): Promise<Queue> {
  const { m, records } = await readUploadRecords();
  const of = (id: string) => records.find((r) => r.id === UPLOADS + id);
  const items = records.filter((r) => r.id.startsWith(`${UPLOADS}v-`)).flatMap((r): Item[] => {
    const ok = stored.safeParse(r.data);
    if (!ok.success) { console.error("[uploads] a video's record doesn't fit its shape"); return []; }
    const { begun, sealed, removed, ...row } = ok.data;
    if (removed) return [];
    const id = r.id.slice(UPLOADS.length);
    const url = sealed ? unseal(itemRef(id), sealed)?.toString("utf8") : undefined;
    return [{ ...row, key: `${row.channel}:${row.print}`, id, version: r.version, ...(begun ? { upload: { url: url ?? "", at: begun } } : {}) }];
  });
  const [link, r, c] = [of("link"), of("run"), of("claims")];
  const list = claims.safeParse(c?.data ?? {});
  // Claims that can't be read must stop an upload, not allow it.
  if (!list.success) throw new Error("The list of begun uploads can't be read");
  const state = run.safeParse(r?.data ?? {});
  return {
    m, items: items.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })),
    link: openKept(typeof link?.data.sealed === "string" ? link.data.sealed : undefined, SERVER),
    run: state.success ? state.data : run.parse({}),
    claims: list.data.list,
    versions: { link: link?.version ?? 0, run: r?.version ?? 0, claims: c?.version ?? 0 },
  };
}

type Patch = { [K in keyof Row]?: Row[K] | null };
/** What a change of a row looks like in the database: nothing is null, and an upload's address is encrypted. */
function toStored(id: string, p: Patch): object {
  const { upload, ...rest } = p;
  const out: Record<string, unknown> = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v === undefined ? null : v]));
  if ("upload" in p) Object.assign(out, upload ? { begun: upload.at, sealed: seal(itemRef(id), Buffer.from(upload.url)) } : { begun: null, sealed: null });
  return out;
}
export const saveItem = (i: Pick<Item, "id" | "version">, patch: Patch, actor: string) => saveUploadRecord(i.id, toStored(i.id, patch), i.version, actor);

/** Changes one of the shared records, trying again when somebody else was faster. `next` gives null to leave it. */
async function change(pick: "link" | "run" | "claims", next: (q: Queue) => object | null, actor: string): Promise<boolean> {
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

/* The founder's changes ---------------------------------------------------------------------- */
const one = { id: z.string().regex(/^v-[0-9a-f]{24}$/), version: z.number().int().positive() };
export const edit = z.object({ ...one, patch: z.strictObject({ ...words, lang, leave: z.array(z.enum(["picture", "subtitles", "playlist"])) }).partial() });
const size = z.number().int().positive();
export const order = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), rows: z.array(edit).min(1).max(300) }),
  z.object({ action: z.literal("start"), channel: z.string(), ids: z.array(one.id).min(1).max(300) }),
  z.object({ action: z.literal("back"), ids: z.array(one.id).min(1).max(300) }),
  z.object({ action: z.literal("remove"), ids: z.array(one.id).min(1).max(300) }),
  /** The page's own uploads, from the PC: asked before a file is begun, and given back when it is off that list. */
  z.object({ action: z.literal("claim"), channel: z.string(), size }),
  z.object({ action: z.literal("release"), channel: z.string(), size }),
]);
export type Done = { ok: true; note?: string } | { ok: false; status: number; error: string };
const no = (status: number, error: string): Done => ({ ok: false, status, error });
const STALE = "This list was changed somewhere else, or an upload has just begun. Reload the page.";

/** Runs `go` over the list, a few at a time. */
export async function each<T, R>(list: T[], go: (x: T) => Promise<R>, wide = 8): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += wide) out.push(...(await Promise.all(list.slice(i, i + wide).map(go))));
  return out;
}
/** Whether the page in the founder's browser has begun this file. */
export const claimed = (q: Queue, i: Item, now: number) => q.claims.some((c) => c.channel === i.channel && c.size === i.file.size && now - c.at < CLAIM_MS);
export const working = (r: Run, now: number) => r.until > now;

export async function apply(o: z.infer<typeof order>, actor: string, now = Date.now()): Promise<Done> {
  if (o.action === "claim") {
    const live = (x: { at: number }) => now - x.at < CLAIM_MS;
    const mine = (x: { channel: string; size: number }) => x.channel === o.channel && x.size === o.size;
    // Written down first and looked up after, as the server does with its own list: of two at the same moment at most one goes on.
    await change("claims", (q) => ({ list: [...q.claims.filter((x) => live(x) && !mine(x)), { channel: o.channel, size: o.size, at: now }].slice(-500) }), actor);
    if (!(await readQueue()).items.some((i) => mine({ channel: i.channel, size: i.file.size }) && (i.go || i.upload) && !i.videoId)) return { ok: true };
    await change("claims", (q) => ({ list: q.claims.filter((x) => !mine(x)) }), actor);
    return no(409, "This file is on your Google Drive list and goes up from there");
  }
  if (o.action === "release") {
    await change("claims", (q) => (q.claims.some((x) => x.channel === o.channel && x.size === o.size) ? { list: q.claims.filter((x) => x.channel !== o.channel || x.size !== o.size) } : null), actor);
    return { ok: true };
  }
  const q = await readQueue();
  if (o.action === "save") {
    const saved = await each(o.rows, async ({ id, version, patch: { leave = [], lang: l, ...patch } }) => {
      const i = q.items.find((x) => x.id === id);
      if (!i || i.version !== version || i.go) return false;
      const begun = !!i.upload || !!i.videoId;
      // YouTube already has the words of a begun upload; what is still to be added can change.
      if (begun && Object.keys(patch).some((k) => k !== "playlist")) return false;
      const p: Patch = { ...patch, ...(l && i.subtitles ? { subtitles: { ...i.subtitles, lang: l } } : {}), ...(i.videoId ? {} : { problem: null }) };
      for (const k of leave) Object.assign(p, { [k]: k === "playlist" ? "" : null });
      if (leave.length) p.sent = { ...i.sent, ...Object.fromEntries(leave.map((k) => [k, undefined])) };
      return !!(await saveItem(i, p, actor));
    });
    return saved.every(Boolean) ? { ok: true } : no(409, STALE);
  }
  const list = q.items.filter((i) => o.ids.includes(i.id));
  if (o.action === "start") {
    if (!q.link.channels.some((c) => c.id === o.channel)) return no(409, "The server isn't connected to this channel. Choose the files from Google Drive again.");
    const fit = list.filter((i) => i.channel === o.channel && !i.go && (i.videoId || !missing(i, now).length));
    const pc = fit.filter((i) => !i.videoId && claimed(q, i, now));
    const saved = await each(fit.filter((i) => !pc.includes(i)), (i) => saveItem(i, { go: true, ...(i.videoId ? {} : { problem: null }) }, actor));
    if (q.run.problem[o.channel]) await saveRun((x) => ({ problem: { ...x.run.problem, [o.channel]: "" } }), actor);
    const n = saved.filter(Boolean).length;
    if (pc.length) return no(409, `${pc.length === 1 ? "One file was" : `${pc.length} files were`} begun from your PC. Finish ${pc.length === 1 ? "it" : "them"} there, or remove ${pc.length === 1 ? "it" : "them"} from that list.${n ? ` The other ${n} are on their way.` : ""}`);
    return n === o.ids.length ? { ok: true } : no(409, n ? `Only ${n} of ${o.ids.length} were started. Reload the page and check the rest.` : STALE);
  }
  const busy = list.some((i) => i.go && i.upload) && working(q.run, now);
  if (busy) return no(409, "One of these is being uploaded right now. Try again in a few minutes.");
  const saved = await each(list, (i) => (o.action === "back" ? saveItem(i, { go: false }, actor) : i.go ? Promise.resolve(null) : saveUploadRecord(i.id, { removed: true, begun: null, sealed: null }, i.version, actor)));
  return saved.length === o.ids.length && saved.every(Boolean) ? { ok: true } : no(409, STALE);
}

/* Files picked in Google Drive ----------------------------------------------------------------- */
export type Picked = { id: string; name: string; mimeType: string; size: number; check: string };
const kind = (f: Picked) => (f.mimeType.startsWith("video/") ? "video" : /^image\/(jpeg|png)$/.test(f.mimeType) ? "picture" : kindOf(f.name));

/** Puts the picked videos on the list, and pictures, subtitles and texts with the video they are named after. Nothing is uploaded yet. */
export async function addPicked(channel: string, account: string, files: Picked[], text: (id: string) => Promise<string>, actor: string): Promise<{ added: number; again: number; other: number }> {
  const { items } = await readQueue();
  const { records } = await readUploadRecords();
  const next = new Map<string, Item>();
  let again = 0, other = 0;
  for (const f of files.filter((x) => kind(x) === "video")) {
    if (!f.size || !f.check) { other++; continue; }
    const id = itemId(channel, f.check);
    if (next.has(id) || items.some((i) => i.id === id)) { again++; continue; }
    const row = newRow(channel, f.check, { name: f.name, size: f.size });
    next.set(id, { ...row, id, version: records.find((r) => r.id === UPLOADS + id)?.version ?? 0, drive: { id: f.id, type: f.mimeType, check: f.check, account } });
  }
  // Those added earlier can still get their picture, subtitles or words.
  const pool = new Map([...items.filter((i) => i.channel === channel && !i.go && !i.upload && !i.videoId).map((i) => [i.id, i] as const), ...next]);
  const names = [...pool.values()].map((i) => i.file.name);
  const changed = new Set(next.keys());
  for (const f of files.filter((x) => kind(x) !== "video").sort((a, b) => a.name.length - b.name.length)) {
    const k = kind(f);
    const mine = k ? belongsTo(f.name, names) : [];
    if (!mine.length || (k === "text" && f.size > 100_000)) { other++; continue; }
    const more = k === "picture" ? { picture: { name: f.name, drive: f.id } } : k === "subtitles" ? { subtitles: { name: f.name, drive: f.id, lang: subtitleLanguage(f.name) } } : readText(await text(f.id)).details;
    for (const [id, i] of pool) if (mine.includes(i.file.name)) { pool.set(id, { ...i, ...more, drive: i.drive }); changed.add(id); }
  }
  const saved = await each([...changed], (id) => {
    const { id: _i, version, key: _k, ...row } = pool.get(id)!;
    void _i; void _k;
    // A file taken off the list before starts clean.
    return saveItem({ id, version }, { ...(next.has(id) ? { picture: null, subtitles: null, sent: null, videoId: null, problem: null, go: false, upload: undefined, removed: false } : {}), ...row } as Patch, actor);
  });
  if (saved.some((v) => !v)) throw new Error("Some files weren't saved");
  return { added: next.size, again, other };
}
