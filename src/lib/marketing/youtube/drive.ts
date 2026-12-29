import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createInflateRaw, inflateRawSync } from "node:zlib";
import type { Shape } from "./list";
import { Halt, Refused, type Net, type Source } from "./upload";

/**
 * Google Drive for the server's uploads: the one folder that is shared with the helper account. Files are read there, and
 * moved from "Not live" to "Live" once they are public; nothing is changed or deleted. A file inside a zip is reached
 * without unpacking the zip anywhere: its place is written `<id of the zip>!<name inside>`.
 */
const FILES = "https://www.googleapis.com/drive/v3/files";
const at = (id: string, query: string) => `${FILES}/${encodeURIComponent(id)}?supportsAllDrives=true&${query}`;
/** How much is held at a time. YouTube takes parts in steps of 256 KB. */
export const PART = 8 * 1024 * 1024;
export type Access = { net: Net; token: (fresh?: boolean) => Promise<string> };
/** `check` is Drive's checksum, or for a file in a zip the zip's own. */
export type Found = { id: string; name: string; mimeType: string; size: number; check: string; /** The folder it is in. */ parent: string; /** It, or a folder around it, says "on hold". */ held?: boolean; /** Of a video, once Drive has worked it out. Never for one in a zip. */ shape?: Shape };

async function get(d: Access, url: string, headers: Record<string, string> = {}, signal?: AbortSignal) {
  for (let tries = 0; ; tries++) {
    const a = await d.net({ method: "GET", url, headers: { Authorization: `Bearer ${await d.token(tries > 0)}`, ...headers }, signal, bytes: true });
    if (a.status === 200 || a.status === 206) return a;
    if (a.status === 401 && tries < 1) continue;
    if (a.status === 404) throw new Refused("The file is no longer in the Google Drive folder.", 404);
    if (a.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(a.text)) throw new Halt("Google Drive API isn't switched on in your Google project yet. Switch it on, wait a minute and try again.", "connect");
    if (a.status === 401) throw new Halt("Google Drive no longer accepts the key. Make a new key and link the folder again.", "connect");
    if (a.status === 403 && !/rate|quota/i.test(a.text)) throw new Refused("Google Drive doesn't let this file be downloaded.", 403);
    throw new Halt("Google Drive can't be reached.");
  }
}
async function bytes(d: Access, id: string, from: number, to: number, signal?: AbortSignal): Promise<Buffer> {
  const { blob } = await get(d, at(id, "alt=media"), { Range: `bytes=${from}-${to}` }, signal);
  if (blob?.size !== to - from + 1) throw new Halt("Google Drive's answer was cut short.");
  return Buffer.from(await blob.arrayBuffer());
}

/* The folder ------------------------------------------------------------------------------- */
const FOLDER = "application/vnd.google-apps.folder";
/** A file or folder with these words in its name is never touched, nor anything inside it. */
const NOT = /not for posting|do not post|don.?t post/i;
/** A video whose own name, or a folder or zip around it, says this is shown but not sent. In other files' names it means nothing. */
export const ON_HOLD = /\bon hold\b/i;
type Raw = { id: string; name: string; mimeType: string; size?: string; md5Checksum?: string; trashed?: boolean; parents?: string[]; videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string } };
/**
 * Google doesn't say whether width and height already count the turn of a phone's video. They are taken as it is seen: Drive
 * has a field for a picture's rotation and none for a video's. A zero is "not known yet".
 */
function shapeOf(v: Raw["videoMediaMetadata"]): Shape | undefined {
  const n = (x: unknown) => (Number(x) > 0 && Number.isFinite(Number(x)) ? Number(x) : undefined);
  const s = { width: n(v?.width), height: n(v?.height), ms: n(v?.durationMillis) };
  return s.width || s.height || s.ms ? s : undefined;
}
const found = (f: Raw): Found => ({ id: f.id, name: f.name.slice(0, 200), mimeType: f.mimeType, size: Number(f.size ?? 0), check: f.md5Checksum ?? "", parent: f.parents?.[0] ?? "", shape: shapeOf(f.videoMediaMetadata) });

type Dir = { id: string; name: string; parent: string };
/** A folder the helper can open, or why it can't. */
async function folder(d: Access, id: string): Promise<Dir> {
  const f = await get(d, at(id, "fields=id,name,mimeType,trashed,parents")).then((a) => JSON.parse(a.text) as Raw, (e: unknown) => {
    if (e instanceof Refused) throw new Halt("The folder can't be opened. Share it with the helper's address as Editor.", "connect");
    throw e;
  });
  if (f.mimeType !== FOLDER) throw new Halt("That link isn't a folder. Open the folder in Google Drive and copy the address of the page.", "connect");
  if (f.trashed) throw new Halt("The folder is in Google Drive's bin.", "connect");
  return { id: f.id, name: f.name.slice(0, 200), parent: f.parents?.[0] ?? "" };
}
const named = (name: string) => name.trim().toLowerCase().replace(/[\s_-]+/g, " ");
/**
 * What a linked folder means. With the folders "Not live" and "Live" in it, videos come from the first and go to the second
 * once they are public. "Not live" itself can be linked too. Any other folder is used as it is, and nothing is moved.
 */
export async function resolveFolder(d: Access, id: string): Promise<{ id: string; name: string; live: string }> {
  const f = await folder(d, id);
  const root = named(f.name) === "not live" && f.parent ? await folder(d, f.parent).catch(() => null) : f;
  if (!root) return { id: f.id, name: f.name, live: "" };
  const q = encodeURIComponent(`'${root.id}' in parents and trashed = false and mimeType = '${FOLDER}'`);
  const inside = (JSON.parse((await get(d, `${FILES}?q=${q}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name)`)).text) as { files?: Raw[] }).files ?? [];
  const [from, to] = ["not live", "live"].map((n) => inside.find((x) => named(x.name) === n)?.id ?? "");
  if (to && !from) throw new Halt("There is a folder Live in it, but none called Not live. Add it, then link the folder again.", "connect");
  return from ? { id: from, name: root.name, live: to } : { id: f.id, name: f.name, live: "" };
}
/** Moves a file. Doing it twice does no harm. */
export async function moveTo(d: Access, id: string, from: string, to: string): Promise<boolean> {
  const url = at(id, `addParents=${encodeURIComponent(to)}&removeParents=${encodeURIComponent(from)}&fields=id`);
  for (let tries = 0; ; tries++) {
    const a = await d.net({ method: "PATCH", url, headers: { Authorization: `Bearer ${await d.token(tries > 0)}`, "Content-Type": "application/json" }, body: "{}" });
    if (a.status === 200) return true;
    if (a.status !== 401 || tries) return false;
  }
}
const MOST = { files: 3000, folders: 300 };
/** Everything in the folder and the folders in it. Throws when any part can't be read, so that a gap is never taken for a deleted file. */
export async function listFolder(d: Access, root: string): Promise<Found[]> {
  const out: Found[] = [];
  const seen = new Map([[root, false]]);
  for (let next = [root]; next.length; ) {
    const some = next.splice(0, 25);
    let page = "";
    do {
      const q = encodeURIComponent(`(${some.map((p) => `'${p}' in parents`).join(" or ")}) and trashed = false`);
      const r = JSON.parse((await get(d, `${FILES}?q=${q}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,files(id,name,mimeType,size,md5Checksum,parents,videoMediaMetadata(width,height,durationMillis))${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`)).text) as { files?: Raw[]; nextPageToken?: string };
      for (const f of r.files ?? []) {
        if (NOT.test(f.name)) continue;
        const held = !!seen.get(f.parents?.[0] ?? "") || ON_HOLD.test(f.name);
        if (f.mimeType !== FOLDER) out.push({ ...found(f), held });
        else if (!seen.has(f.id)) { seen.set(f.id, held); next.push(f.id); }
      }
      page = r.nextPageToken ?? "";
      if (out.length > MOST.files || seen.size > MOST.folders) throw new Halt("The Google Drive folder holds too many files. Link a smaller one.", "connect");
    } while (page);
  }
  return out;
}

/* Zip files --------------------------------------------------------------------------------- */
type Entry = { name: string; size: number; packed: number; crc: string; method: number; at: number };
const TYPES: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };
export const isZip = (f: Pick<Found, "name" | "mimeType">) => /\.zip$/i.test(f.name) || /^application\/(x-)?zip/.test(f.mimeType);
const last = (path: string) => path.split("/").pop()!;

/** What a zip holds, from the list at its end. */
async function entries(d: Access, id: string, size: number): Promise<Entry[]> {
  const no = (why: string) => new Refused(`This zip ${why}. Put the files in the folder without it.`);
  const from = Math.max(0, size - 65_557);
  const tail = await bytes(d, id, from, size - 1);
  let end = tail.length - 22;
  while (end >= 0 && tail.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw no("can't be read");
  const [count, length, start] = [tail.readUInt16LE(end + 10), tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16)];
  if (count === 0xffff || start === 0xffffffff || length > 4_000_000) throw no("is too large to be read");
  const list = start >= from ? tail.subarray(start - from, start - from + length) : length ? await bytes(d, id, start, start + length - 1) : Buffer.alloc(0);
  const out: Entry[] = [];
  for (let p = 0, n = 0; n < count; n++) {
    if (p + 46 > list.length || list.readUInt32LE(p) !== 0x02014b50) throw no("can't be read");
    const [flags, method, nameLength, extra, comment] = [8, 10, 28, 30, 32].map((o) => list.readUInt16LE(p + o));
    const [crc, packed, full, where] = [16, 20, 24, 42].map((o) => list.readUInt32LE(p + o));
    const name = list.subarray(p + 46, p + 46 + nameLength).toString("utf8").replace(/\\/g, "/");
    p += 46 + nameLength + extra + comment;
    if (name.endsWith("/") || NOT.test(name) || /(^|\/)(__MACOSX\/|\._)/.test(name)) continue;
    if (flags & 1) throw no("has a password");
    if (method !== 0 && method !== 8) throw no("is packed in a way that can't be read");
    if ([packed, full, where].includes(0xffffffff)) throw no("is too large to be read");
    out.push({ name, size: full, packed, crc: crc.toString(16).padStart(8, "0"), method, at: where });
  }
  return out;
}
/** The files of a zip, as if they were in a folder of their own. */
export async function listZip(d: Access, zip: Found): Promise<Found[]> {
  return (await entries(d, zip.id, zip.size)).map((e) => ({
    id: `${zip.id}!${e.name}`, name: last(e.name).slice(0, 200), mimeType: TYPES[last(e.name).split(".").pop()!.toLowerCase()] ?? "application/octet-stream",
    size: e.size, check: `${e.crc}-${e.size}`, parent: `${zip.id}!${e.name.slice(0, -last(e.name).length)}`, held: zip.held || ON_HOLD.test(e.name),
  }));
}

/* One file ----------------------------------------------------------------------------------- */
type Open = Found & { entry?: Entry; file: string };
/** A file as it is now, wherever it is. */
export async function describe(d: Access, place: string): Promise<Open> {
  const [file, ...rest] = place.split("!");
  const f = JSON.parse((await get(d, at(file, "fields=id,name,mimeType,size,md5Checksum,trashed,parents"))).text) as Raw;
  if (f.trashed) throw new Refused("The file is in Google Drive's bin.", 404);
  const whole = found(f);
  if (!rest.length) return { ...whole, file };
  const entry = (await entries(d, file, whole.size)).find((e) => e.name === rest.join("!"));
  if (!entry) throw new Refused("The file is no longer in its zip.", 404);
  return { id: place, name: last(entry.name), mimeType: TYPES[entry.name.split(".").pop()!.toLowerCase()] ?? "application/octet-stream", size: entry.size, check: `${entry.crc}-${entry.size}`, parent: "", entry, file };
}
/** Where a packed file's bytes begin: the lengths before it are only written there. */
async function begins(d: Access, f: Open & { entry: Entry }, signal?: AbortSignal) {
  const head = await bytes(d, f.file, f.entry.at, f.entry.at + 29, signal);
  if (head.readUInt32LE(0) !== 0x04034b50) throw new Refused("The zip can't be read. Put the files in the folder without it.");
  return f.entry.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
}
const SMALL = 5_000_000;
/** A small file whole: a picture, subtitles or a text. */
export async function download(d: Access, place: string, signal?: AbortSignal): Promise<Blob> {
  const f = await describe(d, place);
  if (f.size > SMALL) throw new Refused(`${f.name} is too large.`);
  if (!f.entry) return (await get(d, at(f.file, "alt=media"), {}, signal)).blob!;
  if (!f.entry.packed) return new Blob([]);
  const from = await begins(d, { ...f, entry: f.entry }, signal);
  const raw = await bytes(d, f.file, from, from + f.entry.packed - 1, signal);
  return new Blob([new Uint8Array(f.entry.method ? inflateRawSync(raw, { maxOutputLength: SMALL }) : raw)], { type: f.mimeType });
}

/* Drive's own preview of a video, for the page only --------------------------------------------- */
/** Google's hosts for these pictures. Not all of googleusercontent.com: customers' own machines have names there too. */
const PICTURES = /^(lh\d{1,2}(-[a-z]{1,4})?\.googleusercontent\.com|(docs|drive)\.google\.com)$/;
const trusted = (link: string) => { const u = URL.canParse(link) ? new URL(link) : null; return !!u && u.protocol === "https:" && !u.port && !u.username && !u.password && PICTURES.test(u.hostname); };
export const PREVIEW = { most: 2_000_000, ms: 10_000 };
/** The picture Drive made of a video, or null when it has none. Its link is short-lived: asked for each time, never kept or given out. */
export async function preview(d: Access, place: string): Promise<Blob | null> {
  if (place.includes("!")) return null;
  const signal = AbortSignal.timeout(PREVIEW.ms);
  const f = JSON.parse((await get(d, at(place, "fields=trashed,hasThumbnail,thumbnailLink"), {}, signal)).text) as { trashed?: boolean; hasThumbnail?: boolean; thumbnailLink?: string };
  if (f.trashed || !f.hasThumbnail || !f.thumbnailLink) return null;
  let url = f.thumbnailLink;
  for (let hops = 0; hops < 3; hops++) {
    // The key goes along, so every address is checked before it is asked, also one it is sent on to.
    if (!trusted(url)) { console.error("[uploads] a preview wasn't fetched: its host isn't one of Google's known ones"); return null; }
    const a = await d.net({ method: "GET", url, headers: { Authorization: `Bearer ${await d.token()}` }, signal, bytes: true, most: PREVIEW.most });
    const to = a.status >= 300 && a.status < 400 ? a.header("Location") : null;
    if (!to) return a.status === 200 && a.blob && a.blob.size <= PREVIEW.most ? a.blob : null;
    if (!URL.canParse(to, url)) return null;
    url = new URL(to, url).href;
  }
  return null;
}
/** What a picture is, by its first bytes and never by its name. */
export function pictureType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const is = (at: number, ...x: number[]) => x.every((v, n) => b[at + n] === v);
  return is(0, 0xff, 0xd8) ? "image/jpeg" : is(0, 0x89, 0x50) ? "image/png" : is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50) ? "image/webp" : null;
}

/** A video's bytes for the upload, a part at a time. */
export function fromDrive(d: Access, f: Open): Source {
  const plain = (start: () => Promise<number>): Source["part"] => async (from, signal) => {
    const first = await start();
    return new Blob([new Uint8Array(await bytes(d, f.file, first + from, first + Math.min(from + PART, f.size) - 1, signal))]);
  };
  const entry = f.entry;
  if (!entry) return { size: f.size, type: f.mimeType, part: plain(async () => 0) };
  let start: Promise<number> | null = null;
  const where = () => (start ??= begins(d, { ...f, entry }));
  if (!entry.method) return { size: f.size, type: f.mimeType, part: plain(where) };

  // Unpacked on the way. It can only be read forwards, so an upload that goes on from the middle reads the zip again from its start.
  let out: AsyncIterator<Buffer> | null = null, pos = 0, left: Buffer = Buffer.alloc(0);
  async function* packed(signal: AbortSignal) {
    const first = await where();
    for (let p = 0; p < entry!.packed; p += PART) yield await bytes(d, f.file, first + p, first + Math.min(p + PART, entry!.packed) - 1, signal);
  }
  return {
    size: f.size, type: f.mimeType,
    part: async (from, signal) => {
      if (!out || pos !== from) {
        const z = createInflateRaw();
        // Its failure reaches the reader below.
        void pipeline(Readable.from(packed(signal)), z).catch(() => undefined);
        out = z[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
        pos = 0; left = Buffer.alloc(0);
      }
      const want = Math.min(from + PART, f.size) - from;
      const parts: Buffer[] = [];
      try {
        for (let have = 0; have < want; ) {
          if (!left.length) {
            const n = await out.next();
            if (n.done) throw new Refused("The zip can't be read to its end. Put the files in the folder without it.");
            left = n.value;
          }
          const drop = Math.min(from - pos, left.length);
          if (drop > 0) { left = left.subarray(drop); pos += drop; continue; }
          const take = left.subarray(0, want - have);
          parts.push(take); have += take.length; pos += take.length; left = left.subarray(take.length);
        }
      } catch (e) {
        out = null;
        throw e instanceof Halt || e instanceof Refused ? e : new Halt("Google Drive's answer couldn't be read.");
      }
      return new Blob(parts.map((p) => new Uint8Array(p)));
    },
  };
}
