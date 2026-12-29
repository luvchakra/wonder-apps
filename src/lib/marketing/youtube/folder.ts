import "server-only";
import { createHash } from "node:crypto";
import { download, isZip, listFolder, listZip, moveTo, ON_HOLD, type Access, type Found } from "./drive";
import { belongsTo, instant, kindOf, newRow, readTable, readText, sameFile, subtitleLanguage, type Details, type Row, type Shape } from "./list";
import { each, itemId, readQueue, saveFolder, saveItem, type Folder, type Item, type Patch } from "./queue";
import { waiting } from "./plan";
import { Refused } from "./upload";

/**
 * Reads the linked Google Drive folder and brings the list of videos up to date. Each video takes its details from the
 * files beside it that carry its name; the format is described on the page and in docs/dashboard/README.md. What the
 * founder changed on the page is never changed back. A video is known by its content, its place and its file, so that one
 * that was renamed, moved, copied, zipped or replaced never goes up a second time.
 */
type Kind = "video" | "picture" | "subtitles" | "text" | "table";
const kind = (f: Found): Kind | null => (f.mimeType.startsWith("video/") ? "video" : kindOf(f.name) ?? (/\.csv$/i.test(f.name) ? "table" : null));
type Group = { files: Found[]; /** A folder or zip of its own, not the linked folder itself. */ own: boolean; place: string };
const BY = "Google Drive folder";
const OLD_MS = 86_400_000;
const fileOf = (id: string) => id.split("!")[0];
const PASSED = "Its time passed while it was on hold. Choose another time, or don't post it.";
/** What Drive knows of a video's shape and length now, over what it knew of the same content before. */
function shapeFor(i: Item | undefined, v: Found): Shape | undefined {
  const old = i?.drive.check === v.check && i.file.size === v.size ? i.shape : undefined;
  const s = { width: v.shape?.width ?? old?.width, height: v.shape?.height ?? old?.height, ms: v.shape?.ms ?? old?.ms };
  return s.width || s.height || s.ms ? s : undefined;
}
const UNMOVED = "couldn't be moved to Live.";

/** It only reads: nothing in Drive or on YouTube is touched. `between`: no run follows that moves files, so what the last one couldn't move stays said. */
export async function readFolder(f: Folder, d: Access, now: number, between = false): Promise<{ added: number }> {
  const listing = await listFolder(d, f.id);
  // What the founder put into Live himself is public in his eyes, whatever this list knows.
  const posted = f.live ? await listFolder(d, f.live) : [];
  const live = new Set(posted.map((x) => x.size));
  const here = new Set(listing.map((x) => x.id));
  const groups = new Map<string, Group>();
  const put = (key: string, place: string, own: boolean, x: Found) => { const g = groups.get(key) ?? { files: [], own, place }; g.files.push(x); groups.set(key, g); };
  const notes = between ? f.notes.filter((n) => n.includes(UNMOVED)) : [];
  const q = await readQueue();
  const items = q.items.filter((i) => i.channel === f.channel);
  /** The zip itself hasn't changed, but it went into a hold folder or out of one. */
  const crossed = (x: Found) => items.some((i) => waiting(i) && i.drive.id.startsWith(`${x.id}!`) && !!i.held !== (!!x.held || ON_HOLD.test(i.drive.id.slice(x.id.length + 1))));
  const zips: string[] = [];
  for (const x of listing) {
    if (!isZip(x)) { put(x.parent, x.parent, x.parent !== f.id, x); continue; }
    if (!x.size || !x.check) continue;
    zips.push(x.check);
    if (f.zips.includes(x.check) && !crossed(x)) continue;
    try {
      for (const e of await listZip(d, x)) put(e.parent, `${x.parent}/${x.name}!${e.parent.slice(x.id.length + 1)}`, true, e);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      notes.push(`${x.name}: ${e.message}`);
    }
  }

  const texts = new Map<string, Promise<string>>();
  const text = (x: Found) => { if (!texts.has(x.id)) texts.set(x.id, x.size > 200_000 ? Promise.resolve("") : download(d, x.id).then((b) => b.text())); return texts.get(x.id)!; };
  // Tables in the linked folder itself are for every video in it.
  const tables = [...groups.values()].filter((g) => !g.own).flatMap((g) => g.files.filter((x) => kind(x) === "table"));

  const kept = new Set<string>();
  const adopted = new Map<string, Item>();
  const all = [...groups.values()].flatMap((g) => g.files.filter((x) => kind(x) === "video").map((v) => ({ g, v })));
  const placeOf = (g: Group, v: Found) => `${g.place}/${v.name}`;
  // Exact matches first, so that a copy never takes the place of the video it was made from.
  for (const { v } of all) { const i = items.find((x) => x.drive.id === v.id); if (i) { adopted.set(v.id, i); kept.add(i.id); } }

  const saves: { id: string; version: number; patch: Patch }[] = [];
  const sizes = new Set<number>();
  let added = 0;
  for (const { g, v } of all) {
    if (!v.size || !v.check) continue;
    let i = adopted.get(v.id);
    if (!i) {
      const twin = items.find((x) => x.file.size === v.size) ?? items.find((x) => x.from.place === placeOf(g, v) && !here.has(fileOf(x.drive.id)));
      if (twin && (kept.has(twin.id) || here.has(fileOf(twin.drive.id)))) continue;
      if (twin) { i = twin; kept.add(twin.id); }
    }
    if (i?.videoId || i?.upload) {
      if (i.videoId && i.file.size !== v.size) notes.push(`${v.name} has changed since it was posted. To post it as well, give it a new name.`);
      continue;
    }
    if (!i && sizes.has(v.size)) continue;
    if (live.has(v.size)) {
      notes.push(`${v.name} is in the folder Live already, so it isn't posted.`);
      if (i && !i.skip) saves.push({ id: i.id, version: i.version, patch: { skip: true, now: null } });
      continue;
    }
    sizes.add(v.size);

    const videos = g.files.filter((x) => kind(x) === "video");
    const names = videos.map((x) => x.name);
    const mine = (k: Kind) => {
      const l = g.files.filter((x) => kind(x) === k);
      const named = l.filter((x) => belongsTo(x.name, names).includes(v.name)).sort((a, b) => a.name.length - b.name.length);
      // Alone with its files in a folder or zip, a video needs no names to match.
      return named.length || !g.own || videos.length > 1 ? named : l;
    };
    const [lists, words, picture, subtitles] = [[...tables, ...(g.own ? mine("table") : [])], mine("text"), mine("picture").at(-1), mine("subtitles").at(-1)];
    // Someone else may have posted it at that time.
    const passed = !!i?.held && !i.problem && (instant(i.day, i.time) ?? Infinity) < now;
    const parts = createHash("sha256").update(JSON.stringify([v.name, v.check, !!v.held, f.kids, f.ai, ...[...lists, ...words, picture, subtitles].map((x) => x && [x.id, x.check])])).digest("hex").slice(0, 16);
    if (i && !passed && i.from.parts === parts && i.drive.id === v.id) continue;

    const said: Details = {};
    const unread: string[] = [];
    for (const x of lists) {
      const t = readTable(await text(x));
      if (!t.ok) { if (!notes.some((n) => n.startsWith(`${x.name}:`))) notes.push(`${x.name}: ${t.error}`); continue; }
      const row = t.rows.find((r) => sameFile(r.file, v.name));
      if (row) { Object.assign(said, row.details); unread.push(...t.unread.filter((u) => u.endsWith(` for ${row.file}`))); }
    }
    for (const x of words) { const t = readText(await text(x)); Object.assign(said, t.details); unread.push(...t.unread); }
    const id = i?.id ?? itemId(f.channel, v.check);
    const fresh = newRow(f.channel, v.check, { name: v.name, size: v.size });
    const row: Partial<Row> = {
      ...fresh, kids: f.kids, ai: f.ai, ...said,
      picture: picture && { name: picture.name, drive: picture.id },
      subtitles: subtitles && { name: subtitles.name, drive: subtitles.id, lang: subtitleLanguage(subtitles.name) },
    };
    // A time the timetable gave stays until the files name one.
    if (i && !said.day && !said.time) for (const k of ["day", "time", "slot", "late"] as const) Object.assign(row, { [k]: i[k] });
    else Object.assign(row, { slot: undefined, late: undefined });
    for (const k of i?.own ?? []) Object.assign(row, { [k]: i![k as keyof Row] });
    const at = instant(said.day ?? "", said.time ?? "23:59");
    const problem = unread.length ? `Its file has something that can't be read: ${unread.join(", ")}. Correct it there or here.`
      // Also when the table changes for another video: only a new time of its own, in the file or on the page, settles it.
      : (passed || i?.problem === PASSED) && (instant(row.day ?? "", row.time ?? "") ?? 0) <= now ? PASSED
      : !i && at !== null && at < now - OLD_MS ? "The date in its file has passed. Choose another time, or don't post it." : undefined;
    saves.push({
      id, version: i?.version ?? q.left.get(id) ?? 0,
      patch: {
        ...row, drive: { id: v.id, type: v.mimeType, check: v.check }, from: { place: placeOf(g, v), parts }, shape: shapeFor(i, v), problem, held: !!v.held, removed: false, hold: i?.hold ?? false, again: i?.again ?? false,
        ...(i ? {} : { at: now, told: null, skip: null, now: null, own: null, sent: null, videoId: null, found: null, retry: null, live: null, upload: undefined }),
      },
    });
    if (!i) added++;
  }
  // Taken out of the folder before it went up.
  for (const i of items) if (!i.videoId && !i.upload && !kept.has(i.id) && !here.has(fileOf(i.drive.id))) saves.push({ id: i.id, version: i.version, patch: { removed: true } });

  // Shape and length may come later than the video, also for one that is posted. They are saved alone and change nothing else.
  const files = new Map([...posted, ...listing].map((x) => [x.id, x]));
  const saving = new Set(saves.map((s) => s.id));
  for (const i of items) {
    const v = files.get(i.drive.id);
    if (!v?.shape || saving.has(i.id) || v.check !== i.drive.check || v.size !== i.file.size) continue;
    const shape = shapeFor(i, v)!;
    if ((["width", "height", "ms"] as const).some((k) => shape[k] !== i.shape?.[k])) saves.push({ id: i.id, version: i.version, patch: { shape } });
  }

  const done = await each(saves, (s) => saveItem(s, s.patch, BY));
  // What somebody changed at that moment is read again next time.
  await saveFolder(f.channel, (x) => x ? { ...x, read: now, zips: done.every(Boolean) ? zips.slice(-400) : [], notes: notes.map((n) => n.slice(0, 200)).slice(0, 8) } : null, BY);
  return { added };
}

/**
 * Moves what is public from "Not live" to "Live": the video, and the files beside it that no other video there still needs;
 * a zip once every video in it is public. Whether a video may go up is never decided by where it is, so a move that fails only leaves it in
 * place, and is tried again.
 */
export async function moveLive(f: Folder, d: Access): Promise<void> {
  if (!f.live) return;
  const all = (await readQueue()).items.filter((i) => i.channel === f.channel);
  const items = all.filter((i) => i.live);
  if (!items.length) return;
  const listing = await listFolder(d, f.id);
  const done = (x: Found) => items.some((i) => i.drive.id === x.id || i.file.size === x.size);
  const names = items.map((i) => i.file.name);
  const moves = listing.filter((x) => {
    if (isZip(x)) {
      const inside = all.filter((i) => fileOf(i.drive.id) === x.id && !i.skip);
      return inside.length > 0 && inside.every((i) => i.live);
    }
    if (kind(x) === "video") return done(x);
    if (kind(x) === "table") return false;
    const videos = listing.filter((v) => v.parent === x.parent && kind(v) === "video");
    // Alone with its files in a folder of its own, a video needs no names to match.
    if (x.parent !== f.id && videos.length === 1) return done(videos[0]);
    return !belongsTo(x.name, videos.filter((v) => !done(v)).map((v) => v.name)).length && belongsTo(x.name, names).length > 0;
  });
  const stayed = (await each(moves, async (m) => ((await moveTo(d, m.id, m.parent, f.live)) ? "" : m.name))).filter(Boolean);
  if (stayed.length) await saveFolder(f.channel, (x) => x ? { ...x, notes: [`${stayed[0]}${stayed.length > 1 ? ` and ${stayed.length - 1} more` : ""} ${UNMOVED} Share the folder with the helper's address as Editor. Nothing goes up twice because of it.`, ...x.notes].slice(0, 8) } : null, BY);
}
