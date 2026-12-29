import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { sealKept, SERVER, type Kept } from "../../src/lib/marketing/youtube/connect";
import { PART } from "../../src/lib/marketing/youtube/drive";
import { inIndia, instant } from "../../src/lib/marketing/youtube/list";
import { order, readQueue, saveLink, saveRun, type Item } from "../../src/lib/marketing/youtube/queue";
import { choices, fileFor, obey, runSoon, runUploads, shown, starts } from "../../src/lib/marketing/youtube/run";
import { shape } from "../../src/lib/marketing/store";
import { FakeStore } from "./fake-store";
import { FakeYouTube } from "./fake-youtube";

const CH = "UC1234567890123456789012";
const CLIENT = { id: "123-abc.apps.googleusercontent.com", secret: "not-a-real-secret" };
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const READER = { email: "reader@test-project.iam.gserviceaccount.com", key: privateKey };
const MINE: Kept = { clients: [CLIENT], channels: [{ id: CH, title: "Test", client: CLIENT.id, refresh: "yt-refresh" }] };
/** 8:30 PM on 29 December in India. */
const NOW = Date.parse("2026-12-29T15:00:00Z");
const HOUR = 3_600_000;
const ROOT = "root-folder-0001";
const FOLDER = "application/vnd.google-apps.folder";
const real = globalThis.fetch;
let db: FakeStore, yt: FakeYouTube, clock: { now: number };
const ME = "a@example.com";

beforeEach(async () => {
  Object.assign(process.env, { CONNECTIONS_KEY_SECRET: "x".repeat(40), PROGRESS_WRITE_KEY: "k" });
  db = new FakeStore(); yt = new FakeYouTube(); clock = { now: NOW };
  yt.clock = () => clock.now;
  globalThis.fetch = db.fetch;
  dir("Uploads", ROOT, "");
  await saveLink(() => ({ ...MINE, reader: READER }), ME);
});
afterEach(() => { globalThis.fetch = real; });

const opts = () => ({ net: db.net(yt), now: () => clock.now, wait: async (ms: number) => { clock.now += ms; } });
const run = (more: Partial<Parameters<typeof runUploads>[0]> = {}) => {
  const told: string[] = [];
  return runUploads({ ...opts(), signal: new AbortController().signal, tell: async (n) => { told.push(...n); }, ...more }).then((r) => ({ ...r, told }));
};
const ask = (o: object, browser: Kept = MINE) => obey(order.parse(o), ME, browser, opts());
const link = (more: object = {}) => ask({ action: "link", channel: CH, folder: `https://drive.google.com/drive/u/1/folders/${ROOT}?usp=sharing`, times: ["18:00", "11:00"], kids: "no", ai: "yes", ...more });
function dir(name: string, id: string, parent = ROOT) { db.files.set(id, { name, mimeType: FOLDER, bytes: Buffer.alloc(0), md5: "", parent }); }
/** Puts a file into the folder. A number is a video of that many bytes. */
function put(name: string, what: number | string | Buffer, parent = ROOT, id = `id-${parent}-${name}`.replace(/[^\w-]/g, "_")) {
  const bytes = typeof what === "number" ? Buffer.alloc(what, name) : Buffer.from(what);
  const mimeType = /mp4$/.test(name) ? "video/mp4" : /jpg$/.test(name) ? "image/jpeg" : /zip$/.test(name) ? "application/zip" : "text/plain";
  db.files.set(id, { name, mimeType, bytes, md5: createHash("md5").update(bytes).digest("hex"), parent });
  return id;
}
const items = async () => (await readQueue()).items;
const by = async (name: string) => (await items()).find((i) => i.file.name === name || i.title === name)!;
const when = (i: Item) => `${i.day} ${i.time}`;
const act = async (action: string, name: string, more: object = {}) => { const i = await by(name); return ask({ action, id: i.id, version: i.version, ...more }); };
const save = (name: string, patch: object) => act("save", name, { patch });
const say = (title: string, day = "", time = "") => `Title: ${title}\n${day ? `Date: ${day}\n` : ""}${time ? `Time: ${time}\n` : ""}\nWords about it.`;

test("linking: the folder must be shared, and nothing is linked with a wrong address", async () => {
  assert.match((await link({ folder: "https://drive.google.com/file/d/abc" }) as { error: string }).error, /folders/);
  assert.match((await link({ folder: "not-shared-0001" }) as { error: string }).error, /Share it with the helper/);
  assert.match((await link({ folder: put("a.mp4", 10) }) as { error: string }).error, /isn't a folder/);
  assert.equal((await readQueue()).folders.length, 0);
  assert.equal((await run()).state, "nothing");
  assert.deepEqual(await link(), { ok: true });
  assert.deepEqual((await readQueue()).folders.map((f) => [f.name, f.times, f.paused]), [["Uploads", ["11:00", "18:00"], false]]);
});

test("the helper's key: only a key file from Google is taken, and only its address is ever shown", async () => {
  assert.equal((await ask({ action: "reader", file: "{}" })).ok, false);
  assert.equal((await ask({ action: "reader", file: JSON.stringify({ client_email: "x@evil.example", private_key: privateKey }) })).ok, false);
  assert.equal((await ask({ action: "reader", file: JSON.stringify({ client_email: "two@p.iam.gserviceaccount.com", private_key: privateKey, token_uri: "https://evil.example" }) })).ok, true);
  assert.equal(shown(await readQueue(), CH, NOW).reader, "two@p.iam.gserviceaccount.com");
});

test("a new video gets its details, its files and the next free time, and goes up only shortly before it", async () => {
  await link();
  put("01 park.mp4", 1000); put("01 park.txt", `${say("In the park")}`); put("01 park.jpg", "jpg"); put("01 park hi.srt", "1");
  put("02 river (YouTube Short).mp4", 1100); put("02 river (YouTube wide).mp4", 1200); put("02 river (caption).txt", say("By the river", "31 Dec 2026", "8:15 PM")); put("02 river (wide cover).jpg", "jpg2");
  put("notes.txt", "Title: of no video");
  assert.deepEqual((await run()).told, []);
  assert.equal(yt.begun, 0, "nothing goes to YouTube days before");
  const [a, short, wide] = [await by("01 park.mp4"), await by("02 river (YouTube Short).mp4"), await by("02 river (YouTube wide).mp4")];
  assert.deepEqual([a.title, a.kids, a.ai, a.picture?.name, a.subtitles?.lang, when(a), a.slot], ["In the park", "no", "yes", "01 park.jpg", "hi", "2026-12-30 11:00", true]);
  // One text for both: the second a quarter of an hour later.
  assert.deepEqual([when(short), when(wide), short.picture, wide.picture?.name], ["2026-12-31 20:15", "2026-12-31 20:30", undefined, "02 river (wide cover).jpg"]);

  clock.now = instant("2026-12-30", "04:59")!;
  assert.equal((await run()).sent, 0);
  clock.now = instant("2026-12-30", "05:01")!;
  assert.equal((await run()).sent, 1);
  assert.deepEqual([yt.videos[0].privacy, yt.videos[0].publishAt], ["private", "2026-12-30T05:30:00.000Z"]);
  assert.deepEqual([yt.pictures, yt.captions], [["vid1"], [{ videoId: "vid1", language: "hi" }]]);
  assert.equal((await run()).sent, 0);
});

test("nothing is guessed: without a title or the two answers a video waits, and the founder is told once, not at once", async () => {
  await link({ kids: "" });
  put("a.mp4", 1000); put("b.mp4", 1100); put("b.txt", `Title: B\nMade for kids: Yes\n\nWords`);
  assert.deepEqual((await run()).told, []);
  assert.deepEqual([(await by("a.mp4")).day, (await by("b.mp4")).kids, when(await by("b.mp4"))], ["", "yes", "2026-12-30 11:00"]);
  clock.now += 2 * HOUR;
  assert.match((await run()).told.join(), /"a.mp4" waits: add a title, say whether it is made for kids/);
  clock.now += 2 * HOUR;
  assert.deepEqual((await run()).told, []);
  // The text comes later, and the answer for all is given: it gets the next free time by itself.
  put("a.txt", say("A"));
  await ask({ action: "settings", channel: CH, times: ["11:00", "18:00"], kids: "no", ai: "yes" });
  await run();
  assert.equal(when(await by("a.mp4")), "2026-12-30 18:00");
});

test("what is changed on the page wins over the files, for good", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("From the file", "2027-01-05", "20:15"));
  await run();
  assert.deepEqual(await save("a.mp4", { title: "Mine", day: "2027-01-03" }), { ok: true });
  assert.equal((await save("a.mp4", { title: "x" })).ok, true);
  await save("a.mp4", { title: "Mine" });
  put("a.txt", `Title: Newer\nDate: 2027-01-09\nTags: one, two\n\nNew words`);
  await run();
  const i = await by("a.mp4");
  assert.deepEqual([i.title, when(i), i.tags, i.description], ["Mine", "2027-01-03 20:15", "one, two", "New words"]);
  const old = { action: "save", id: i.id, version: i.version - 1, patch: { title: "Late" } };
  assert.equal((await ask(old)).ok, false, "a page that is behind can't overwrite");
  // Emptied: the timetable gives a time again.
  await save("a.mp4", { day: "", time: "" });
  assert.deepEqual([when(await by("a.mp4")), (await by("a.mp4")).slot], ["2026-12-30 11:00", true]);
});

test("a picture and subtitles can be chosen from the folder or typed", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A")); const other = put("other.jpg", "other picture"); put("a.en.srt", "words");
  await run();
  assert.deepEqual((await choices(await readQueue(), CH, db.net(yt))).pictures, [{ name: "other.jpg", drive: other }]);
  assert.deepEqual(await save("a.mp4", { picture: { name: "other.jpg", drive: other }, subtitles: { name: "a.en.srt", text: "better words", lang: "en" } }), { ok: true });
  const q = await readQueue();
  assert.equal(await (await fileFor(q, q.items[0].id, "picture", db.net(yt)))!.text(), "other picture");
  assert.equal(await (await fileFor(q, q.items[0].id, "subtitles", db.net(yt)))!.text(), "better words");
  assert.equal(order.safeParse({ action: "save", id: q.items[0].id, version: 1, patch: { subtitles: { name: "a", text: "x".repeat(20_000), lang: "en" } } }).success, false);
  clock.now += 10 * HOUR;
  assert.equal((await run()).sent, 1);
  assert.deepEqual([yt.pictures.length, yt.captions.length], [1, 1]);
});

test("the same video never goes up twice: renamed, moved, copied, zipped or replaced", async () => {
  await link();
  dir("Next", "next-folder-001");
  const id = put("a.mp4", 1000); put("a.txt", say("A", "2026-12-30", "01:00"));
  put("Copy of a.mp4", db.files.get(id)!.bytes);
  put("all.zip", Buffer.from(zipSync({ "a.mp4": new Uint8Array(db.files.get(id)!.bytes), "a.txt": strToU8(say("Zipped")) })));
  await run();
  assert.equal((await items()).length, 1);
  assert.equal(yt.videos.length, 1);
  // Renamed and moved; then deleted, so that only the copies are left; then a new version under the old name.
  Object.assign(db.files.get(id)!, { name: "b.mp4", parent: "next-folder-001" });
  await run();
  db.files.delete(id);
  await run();
  put("a.mp4", 1500);
  put("Copy of a.mp4", 1501, ROOT, "another-id-0001");
  clock.now += HOUR;
  await run();
  assert.deepEqual([yt.videos.length, (await items()).filter((i) => i.videoId).length], [1, 1]);
  assert.match((await readQueue()).folders[0].notes.join(), /a.mp4 has changed since it was posted/);
});

test("a video replaced before it went up stays one video, with the founder's changes", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A"));
  await run();
  await save("a.mp4", { title: "Mine" });
  put("a.mp4", 1700, ROOT, "new-id-000001"); db.files.delete(`id-${ROOT}-a_mp4`);
  await run();
  const l = await items();
  assert.deepEqual([l.length, l[0].title, l[0].file.size, when(l[0])], [1, "Mine", 1700, "2026-12-30 11:00"]);
  clock.now = instant("2026-12-30", "06:00")!;
  await run();
  assert.deepEqual(yt.videos.map((v) => [v.title, v.size]), [["Mine", 1700]]);
  // Taken out of the folder in time, a video leaves the timetable, and comes back with its file.
  const b = put("b.mp4", 1100); put("b.txt", say("B"));
  await run();
  const file = db.files.get(b)!;
  db.files.delete(b);
  await run();
  assert.equal(await by("b.mp4"), undefined);
  db.files.set(b, file);
  await run();
  assert.equal((await by("b.mp4")).title, "B");
});

test("zips and folders of their own: packed or not, with any names, and read again only when they change", async () => {
  await link();
  const video = Buffer.from(Uint8Array.from({ length: PART + 5000 }, (_, i) => (i * 7919) % 251));
  put("one.zip", Buffer.from(zipSync({ "one/final.mp4": new Uint8Array(video), "one/details.txt": strToU8(say("Packed", "30 Dec 2026", "1:00 AM")), "one/thumbnail.jpg": strToU8("jpg"), "__MACOSX/one/._final.mp4": strToU8("x") }, { level: 6 })));
  put("two.zip", Buffer.from(zipSync({ "film.mp4": new Uint8Array(900), "film.txt": strToU8(say("Stored", "30 Dec 2026", "1:15 AM")) }, { level: 0 })));
  dir("Three", "three-folder-01"); put("clip.mp4", 1234, "three-folder-01"); put("words.txt", say("In a folder"), "three-folder-01");
  put("broken.zip", "this is no zip");
  yt.breaks = [{ bytes: 256 * 1024 }];
  const r = await run();
  assert.deepEqual([r.sent, yt.videos.map((v) => [v.title, v.size]).reverse()], [2, [["Packed", video.length], ["Stored", 900]]]);
  assert.equal(yt.pictures.length, 1);
  assert.equal((await by("clip.mp4")).title, "In a folder");
  assert.match((await readQueue()).folders[0].notes.join(), /broken.zip: This zip can't be read/);
  db.asked = [];
  await run();
  assert.ok(!db.asked.some((x) => /one.zip|two.zip|words/.test(x)), db.asked.join());
});

/** The founder's layout: "Not live" and "Live" in the shared folder. */
const layout = () => { dir("Not live", "not-live-0001"); dir("Live", "live-0001"); };
const where = (id: string) => db.files.get(id)!.parent;

test("Not live and Live: only Not live is read, and what is public moves to Live with its files", async () => {
  layout();
  assert.deepEqual(await link(), { ok: true });
  assert.deepEqual((await readQueue()).folders.map((f) => [f.name, f.id, f.live]), [["Uploads", "not-live-0001", "live-0001"]]);
  const N = "not-live-0001";
  put("outside.mp4", 900);
  put("posted before.mp4", 950, "live-0001");
  const again = put("posted before.mp4", 950, N);
  const a = [put("01 park (short).mp4", 1000, N), put("01 park (short).txt", say("Park, short", "2026-12-30", "11:00"), N)];
  const b = [put("01 park (wide).mp4", 1100, N), put("01 park (wide).txt", say("Park, wide", "2026-12-30", "18:00"), N), put("01 park (wide cover).jpg", "jpg", N)];
  const shared = put("01 park.srt", "1", N);
  dir("river", "sub-0001", N);
  const own = [put("video.mp4", 1200, "sub-0001"), put("words.txt", say("River", "2026-12-30", "11:15"), "sub-0001")];
  await run();
  assert.deepEqual((await items()).map((i) => i.title).sort(), ["Park, short", "Park, wide", "River"]);
  assert.match((await readQueue()).folders[0].notes.join(), /posted before.mp4 is in the folder Live already/);
  assert.equal(where(again), N, "the founder's own files are left where they are");
  clock.now = instant("2026-12-30", "09:00")!;
  assert.equal((await run()).sent, 2);
  assert.deepEqual([...a, ...own].map(where).filter((p) => p === "live-0001"), [], "not before they are public");
  clock.now = instant("2026-12-30", "11:20")!;
  assert.equal((await run()).sent, 0);
  assert.deepEqual([...a, ...own].map(where), Array(4).fill("live-0001"));
  assert.deepEqual([...b, shared].map(where), Array(4).fill(N), "what the wide one still needs stays");
  clock.now = instant("2026-12-30", "13:00")!;
  assert.equal((await run()).sent, 1);
  clock.now = instant("2026-12-30", "18:10")!;
  await run();
  assert.deepEqual([...b, shared].map(where), Array(4).fill("live-0001"));
  await run();
  assert.deepEqual([yt.begun, shown(await readQueue(), CH, clock.now).rows.filter((r) => r.videoId).length], [3, 3]);
});

test("Not live can be linked itself, a zip moves when all of it is public, and Upload now moves at once", async () => {
  layout();
  await link({ folder: "https://drive.google.com/drive/folders/not-live-0001" });
  assert.equal((await readQueue()).folders[0].live, "live-0001");
  const zip = put("two.zip", Buffer.from(zipSync({ "a.mp4": new Uint8Array(1000), "a.txt": strToU8(say("A")), "b.mp4": new Uint8Array(1100), "b.txt": strToU8(say("B")) })), "not-live-0001");
  await run();
  await act("now", "A");
  assert.equal((await run()).sent, 1);
  assert.equal(where(zip), "not-live-0001");
  await act("now", "B");
  assert.equal((await run()).sent, 1);
  assert.equal(where(zip), "live-0001");
});

test("a move that isn't allowed is said on the page and never sends a video again", async () => {
  layout(); db.viewer = true;
  await link();
  const id = put("a.mp4", 1000, "not-live-0001"); put("a.txt", say("A"), "not-live-0001");
  await run();
  await act("now", "A");
  assert.equal((await run()).sent, 1);
  await run();
  assert.equal(where(id), "not-live-0001");
  assert.match((await readQueue()).folders[0].notes.join(), /couldn't be moved to Live. Share .* as Editor/);
  db.viewer = false;
  await run(); await run();
  assert.deepEqual([where(id), yt.begun, (await readQueue()).folders[0].notes], ["live-0001", 1, []]);
});

test("a video that isn't public at its time stays in Not live, and the founder is told once", async () => {
  layout(); yt.clock = null;
  await link();
  const id = put("a.mp4", 1000, "not-live-0001"); put("a.txt", say("A", "2026-12-30", "11:00"), "not-live-0001");
  clock.now = instant("2026-12-30", "09:00")!;
  await run();
  clock.now = instant("2026-12-30", "11:40")!;
  assert.match((await run()).told.join(), /doesn't show it to everybody/);
  assert.deepEqual((await run()).told, []);
  assert.equal(where(id), "not-live-0001");
  yt.videos[0].privacy = "public";
  await run();
  assert.deepEqual([where(id), (await by("a.mp4")).problem], ["live-0001", undefined]);
});

test("on hold: shown with its time, never sent, and released by moving it", async () => {
  layout(); dir("On hold until the handover", "held-0001", "not-live-0001");
  await link();
  const a = put("a.mp4", 1000, "held-0001"), at = put("a.txt", say("A", "2026-12-30", "11:00"), "held-0001");
  const b = put("b.mp4", 1100, "held-0001"), bt = put("b.txt", say("B", "2026-12-31", "11:00"), "held-0001");
  put("c.mp4", 1200, "held-0001"); put("c.txt", say("C", "2026-12-30", "11:00"), "held-0001");
  await run();
  assert.deepEqual([when(await by("a.mp4")), (await by("a.mp4")).held], ["2026-12-30 11:00", true]);
  assert.match((await act("now", "a.mp4") as { error: string }).error, /on hold/);
  clock.now = instant("2026-12-30", "09:00")!;
  const r = await run();
  assert.deepEqual([r.sent, r.told, yt.begun], [0, [], 0]);
  clock.now = instant("2026-12-30", "12:00")!;
  await run();
  assert.match((await by("a.mp4")).problem ?? "", /time passed while it was on hold/);
  // Somebody else posted this one: into Live with it. The others are released.
  for (const [id, to] of [[a, "live-0001"], [at, "live-0001"], [b, "not-live-0001"], [bt, "not-live-0001"]]) db.files.get(id)!.parent = to;
  db.files.get("held-0001")!.name = "Released";
  await run();
  assert.equal(await by("a.mp4"), undefined);
  assert.match((await by("c.mp4")).problem ?? "", /time passed while it was on hold/, "not posted late by itself: it may be out already");
  assert.deepEqual([(await by("b.mp4")).held, when(await by("b.mp4"))], [false, "2026-12-31 11:00"]);
  clock.now = instant("2026-12-31", "06:00")!;
  assert.equal((await run()).sent, 1);
  assert.equal(yt.videos[0].title, "B");
});

/** A hold folder in "Not live" with two videos, and their table beside it or in it, whose own name says "on hold" too. */
async function heldWithTable(table = "not-live-0001") {
  layout(); dir("On hold until the handover", "held-0001", "not-live-0001");
  await link();
  const ids = [put("a.mp4", 1000, "held-0001"), put("b.mp4", 1100, "held-0001"),
    put("videos on hold.csv", "File,Title,Date,Time,On hold\na.mp4,A,2026-12-31,11:00,yes\nb.mp4,B,2026-12-31,18:00,yes\n", table)];
  await run();
  return { ids, out: () => { for (const id of ids) db.files.get(id)!.parent = "not-live-0001"; } };
}
const page = async () => shown(await readQueue(), CH, clock.now);
const holds = async () => (await page()).rows.map((r) => !!r.held);

test("moved out of the hold folder: the saved reading still says on hold, and opening the page reads again and releases them", async () => {
  const { out } = await heldWithTable();
  await save("a.mp4", { title: "Mine", time: "12:30" });
  out();
  clock.now += 12 * 60_000;
  assert.deepEqual(await holds(), [true, true], "only the last reading, 12 minutes old");
  assert.equal((await page()).stale, true);
  assert.deepEqual(await ask({ action: "read", channel: CH }), { ok: true });
  assert.deepEqual(await holds(), [false, false], "the table's own name and its column hold nothing");
  const [a, b] = [await by("a.mp4"), await by("b.mp4")];
  assert.deepEqual([a.title, when(a), b.title, when(b), a.problem, b.problem], ["Mine", "2026-12-31 12:30", "B", "2026-12-31 18:00", undefined, undefined]);
  const s = await page();
  assert.deepEqual([s.stale, s.busy, s.folder?.read], [false, false, clock.now]);
  clock.now = instant("2026-12-31", "07:00")!;
  assert.equal((await run()).sent, 1);
  clock.now = instant("2026-12-31", "12:15")!;
  assert.equal((await run()).sent, 1);
  assert.deepEqual(yt.videos.map((v) => [v.title, v.publishAt]).reverse(), [["Mine", "2026-12-31T07:00:00.000Z"], ["B", "2026-12-31T12:30:00.000Z"]]);
});

test("the next ordinary reading releases them too, also when the table moves with them, and no other file's name holds a video", async () => {
  const { out } = await heldWithTable("held-0001");
  assert.deepEqual(await holds(), [true, true]);
  out();
  await run();
  assert.deepEqual([await holds(), when(await by("a.mp4"))], [[false, false], "2026-12-31 11:00"]);
  // Never in a hold folder: a table and a text with such names beside them.
  put("c.mp4", 1200, "not-live-0001"); put("c on hold.txt", say("C"), "not-live-0001"); put("more on hold.csv", "File,Title\nc.mp4,C\n", "not-live-0001");
  put("d on hold.mp4", 1300, "not-live-0001");
  await run();
  assert.deepEqual([(await by("c.mp4")).held, (await by("d on hold.mp4")).held], [false, true], "a video's own name does hold it");
});

test("a reading that breaks off releases nothing by half, and the next one does", async () => {
  const { out } = await heldWithTable();
  out();
  clock.now += 12 * 60_000;
  const net = db.net(yt);
  const broken: typeof net = async (c) => (c.url.includes("/drive/") ? { status: 500, text: "", header: () => null } : net(c));
  assert.equal((await obey(order.parse({ action: "read", channel: CH }), ME, MINE, { ...opts(), net: broken })).ok, false);
  assert.deepEqual([await holds(), (await page()).busy, (await page()).stale], [[true, true], false, true]);
  // One video is changed at the very moment of the reading: that one is left for the next.
  db.before = (id, patch) => { if (!("held" in patch)) return; db.before = null; const r = db.records.get(id)!; db.save(id, { tags: "x" }, r.version); };
  await run();
  assert.deepEqual((await holds()).sort(), [false, true]);
  await run();
  assert.deepEqual(await holds(), [false, false]);
});

test("a zip that goes into a hold folder or out of one is read again, though it hasn't changed", async () => {
  layout(); dir("On hold", "held-0001", "not-live-0001"); dir("deeper", "held-0002", "held-0001");
  await link();
  const zip = put("one.zip", Buffer.from(zipSync({ "film.mp4": new Uint8Array(900), "film.txt": strToU8(say("Packed", "2026-12-31", "11:00")), "On hold/later.mp4": new Uint8Array(950) }, { level: 0 })), "held-0002");
  const held = async () => [(await by("film.mp4")).held, (await by("later.mp4")).held];
  await run();
  assert.deepEqual(await held(), [true, true]);
  await save("film.mp4", { title: "Mine" });
  db.files.get(zip)!.parent = "not-live-0001";
  await run();
  assert.deepEqual([await held(), (await by("film.mp4")).title, when(await by("film.mp4"))], [[false, true], "Mine", "2026-12-31 11:00"], "a hold folder inside the zip still holds");
  db.asked = [];
  await run();
  assert.ok(!db.asked.some((x) => /one.zip/.test(x)), "not again without a reason");
  db.files.get(zip)!.parent = "held-0002";
  clock.now = instant("2026-12-31", "09:00")!;
  assert.equal((await run()).sent, 0);
  assert.deepEqual(await held(), [true, true]);
  assert.match((await act("now", "film.mp4") as { error: string }).error, /on hold/);
});

test("a time that passed on hold: a new time in the table settles it, a change for another video doesn't", async () => {
  const { ids, out } = await heldWithTable();
  clock.now = instant("2026-12-31", "19:00")!;
  await run();
  out();
  const table = (b: string) => put("videos on hold.csv", `File,Title,Date,Time\na.mp4,A,2026-12-31,11:00\nb.mp4,B,${b}\n`, "not-live-0001", ids[2]);
  table("2027-01-02,18:00");
  await run();
  const [a, b] = [await by("a.mp4"), await by("b.mp4")];
  assert.match(a.problem!, /time passed while it was on hold/);
  assert.deepEqual([b.held, b.problem, when(b)], [false, undefined, "2027-01-02 18:00"]);
  table("2027-01-03,18:00");
  await run();
  assert.match((await by("a.mp4")).problem!, /time passed while it was on hold/, "it may be out already");
  assert.equal(yt.begun, 0);
});

test("a reading for an opened page only reads: nothing goes up, moves, goes public or is emailed", async () => {
  layout();
  await link();
  put("a.mp4", 1000, "not-live-0001"); put("a.txt", say("A", "2026-12-30", "01:00"), "not-live-0001");
  await run();
  assert.equal(yt.begun, 1);
  put("b.mp4", 1100, "not-live-0001"); put("b.txt", say("B", "2026-12-30", "03:00"), "not-live-0001");
  clock.now = instant("2026-12-30", "01:30")!;
  db.asked = [];
  const net = db.net(yt), calls: string[] = [];
  assert.deepEqual(await obey(order.parse({ action: "read", channel: CH }), ME, MINE, { ...opts(), net: async (c) => { calls.push(`${c.method} ${new URL(c.url).pathname.slice(0, 7)}`); return net(c); } }), { ok: true });
  assert.deepEqual([...new Set(calls)], ["GET /drive/"], "only Google Drive, and only to read");
  assert.deepEqual([when(await by("b.mp4")), yt.begun, (await by("a.mp4")).live], ["2026-12-30 03:00", 1, undefined]);
  assert.deepEqual([starts(order.parse({ action: "read", channel: CH })), starts(order.parse({ action: "look", channel: CH }))], [false, true]);
  // The two-hourly run does the rest.
  assert.equal((await run()).sent, 1);
  assert.equal(where("id-not-live-0001-a_mp4"), "live-0001");
});

test("no reading for an opened page when it is fresh, paused, limited, held or going on", async () => {
  await link(); await run();
  const none = async (why: string) => {
    db.asked = [];
    assert.equal((await page()).stale, false, why);
    assert.deepEqual(await ask({ action: "read", channel: CH }), { ok: true });
    assert.deepEqual(db.asked, [], why);
  };
  clock.now += 4 * 60_000;
  await none("fresh");
  clock.now += HOUR;
  assert.equal((await page()).stale, true);
  await ask({ action: "pause", channel: CH, paused: true });
  await none("paused");
  await ask({ action: "pause", channel: CH, paused: false });
  await saveRun(() => ({ hold: { [CH]: clock.now + HOUR } }));
  await none("limited");
  await saveRun(() => ({ hold: {}, until: clock.now + 60_000 }));
  await none("going on");
  await saveRun(() => ({ until: 0 }));
  const q = await readQueue();
  q.m.controls.paused = true;
  assert.equal(shown(q, CH, clock.now).stale, false, "held");
  assert.equal((await page()).stale, true);
});

test("the two-hourly run waits for a reading instead of missing its turn", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A", "2026-12-30", "01:00"));
  await saveRun(() => ({ until: clock.now + 20_000, reading: true }));
  assert.deepEqual([(await run()).sent, (await readQueue()).run.reading], [1, false]);
  await saveRun(() => ({ until: clock.now + 20_000 }));
  assert.equal((await run()).state, "busy", "a whole run is left alone");
});

test("a table for many videos, and files that aren't for posting", async () => {
  await link();
  dir("Older versions, not for posting", "old-folder-0001"); put("old.mp4", 5000, "old-folder-0001");
  put("Small version, not for posting: a.mp4", 5001);
  put("a.mp4", 1000); put("b.mp4", 1100);
  put("table.csv", 'File,Title,Date,Time,Made for kids,Category\na.mp4,"First, of two",2 Jan 2027,20:15,yes,Entertainment\nb.mp4,Second,,,,Nonsense\n');
  await run();
  const [a, b] = await items();
  assert.equal((await items()).length, 2);
  assert.deepEqual([a.title, when(a), a.kids, a.category], ["First, of two", "2027-01-02 20:15", "yes", "24"]);
  assert.match(b.problem!, /the category "Nonsense"/);
  await save("b.mp4", { category: "27" });
  assert.equal(when(await by("b.mp4")), "2026-12-30 11:00");
});

test("a date that has passed in the file waits for the founder", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A", "3 Dec 2026", "20:15"));
  await run();
  assert.match((await by("a.mp4")).problem!, /has passed/);
  assert.equal(yt.begun, 0);
  await save("a.mp4", { day: "2026-12-30", time: "01:00" });
  assert.equal((await run()).sent, 1);
});

/** Three videos without a time of their own. */
async function three() {
  await link();
  for (const [n, size] of [["a", 1000], ["b", 1100], ["c", 1200]] as const) { put(`${n}.mp4`, size); put(`${n}.txt`, say(n.toUpperCase())); }
  await run();
}

test("Upload now: public at once, off the timetable, and the next video without a fixed date takes its place", async () => {
  await three();
  await save("c.mp4", { day: "2027-01-05", time: "20:15" });
  assert.deepEqual([when(await by("a.mp4")), when(await by("b.mp4"))], ["2026-12-30 11:00", "2026-12-30 18:00"]);
  assert.deepEqual(await act("now", "a.mp4"), { ok: true });
  assert.equal((await runSoon({ ...opts(), tell: async () => {} })).sent, 1);
  assert.deepEqual([yt.videos[0].title, yt.videos[0].privacy, yt.videos[0].publishAt], ["A", "public", undefined]);
  const [a, b, c] = await items();
  assert.deepEqual([a.now, when(a), a.problem], [undefined, `${inIndia(clock.now).day} ${inIndia(clock.now).time}`, undefined]);
  assert.deepEqual([when(b), when(c)], ["2026-12-30 11:00", "2027-01-05 20:15"]);
  assert.equal((await act("now", "a.mp4")).ok, false, "a public one is left alone");
  assert.equal(yt.videos.length, 1);
});

test("Upload now and the timer at the same moment send it once", async () => {
  await three();
  clock.now = instant("2026-12-30", "06:00")!;
  // Pressed just as the timer begins this very video.
  const key = `activity-upload-${(await by("a.mp4")).id}`;
  let pressed: { ok: boolean } | null = null;
  db.before = (at, patch) => { if (at === key && patch.sealed) { db.before = null; db.save(key, { now: true }, db.records.get(key)!.version); pressed = { ok: true }; } };
  const r = await run();
  assert.ok(pressed);
  assert.deepEqual([r.sent, yt.videos.length, yt.videos[0].privacy], [1, 1, "public"]);
  // Two runs at once: one works, and the one that was asked for follows it.
  clock.now = instant("2026-12-30", "13:00")!;
  const l = await Promise.all([run(), run()]);
  assert.deepEqual(l.map((x) => x.state).sort(), ["busy", "ran"]);
  assert.equal(yt.videos.length, 2);
  db.records.get("activity-upload-run")!.data.until = clock.now + 300_000;
  await act("now", "c.mp4");
  assert.equal((await runSoon({ ...opts(), tell: async () => {} })).sent, 1);
  assert.deepEqual([yt.videos.length, yt.videos[0].title, yt.videos[0].privacy], [3, "C", "public"]);
});

test("a video that is on YouTube and waits there: its time, words and picture can still change, or it goes public now", async () => {
  await three();
  clock.now = instant("2026-12-30", "06:00")!;
  await run();
  assert.deepEqual(await save("a.mp4", { title: "Better", time: "13:30" }), { ok: true });
  assert.deepEqual([yt.videos[0].title, yt.videos[0].publishAt, when(await by("a.mp4"))], ["Better", "2026-12-30T08:00:00.000Z", "2026-12-30 13:30"]);
  assert.match((await save("a.mp4", { time: "05:00" }) as { error: string }).error, /has passed/);
  assert.deepEqual(await act("now", "a.mp4"), { ok: true });
  assert.deepEqual([yt.videos[0].privacy, yt.videos[0].publishAt, yt.videos.length], ["public", undefined, 1]);
  assert.match((await save("a.mp4", { title: "Too late" }) as { error: string }).error, /public already/);
  assert.equal(yt.videos[0].title, "Better");
});

test("the pause holds the folder, but not what the founder sends himself", async () => {
  await three();
  await ask({ action: "pause", channel: CH, paused: true });
  clock.now = instant("2026-12-30", "06:00")!;
  assert.equal((await run()).sent, 0);
  await act("now", "b.mp4");
  assert.deepEqual([(await run()).sent, yt.videos[0].title], [1, "B"]);
  // Its time passed during the pause: it gets the next free one, and the page says so.
  clock.now = instant("2026-12-30", "12:00")!;
  await ask({ action: "pause", channel: CH, paused: false });
  await run();
  assert.equal(when(await by("a.mp4")), "2026-12-30 18:00");
  // All marketing paused holds everything, whoever asks.
  db.records.set("controls", { id: "controls", version: 1, updated_at: "", data: { paused: true } });
  await act("now", "a.mp4");
  assert.equal((await run()).sent, 0);
});

test("a daily limit: the rest goes up later by itself, and one with a fixed time that passed is moved, not lost", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A", "2026-12-30", "11:00")); put("b.mp4", 1100); put("b.txt", say("B", "2026-12-30", "11:05"));
  yt.limit = 1;
  clock.now = instant("2026-12-30", "09:00")!;
  const first = await run();
  assert.deepEqual([first.sent, first.told], [1, []]);
  assert.match((await readQueue()).run.problem[CH], /daily limit/);
  yt.limit = 9;
  assert.equal((await run()).sent, 0, "not tried again at once");
  clock.now = instant("2026-12-30", "12:30")!;
  const r = await run();
  const b = await by("b.mp4");
  assert.deepEqual([r.sent, r.told, when(b), b.late], [1, [], "2026-12-30 18:00", instant("2026-12-30", "11:05")]);
  assert.equal(yt.videos[0].publishAt, "2026-12-30T12:30:00.000Z");
});

test("an upload cut off by its time doesn't go public by finishing late", async () => {
  await link();
  put("a.mp4", PART * 2); put("a.txt", say("A", "2026-12-30", "11:00"));
  clock.now = instant("2026-12-30", "10:30")!;
  const cut = new AbortController();
  const net = db.net(yt);
  let parts = 0;
  await run({ signal: cut.signal, net: async (c) => { const a = await net(c); if (c.method === "PUT" && ++parts === 1) cut.abort(); return a; } });
  assert.ok((await by("a.mp4")).upload);
  assert.match((await save("a.mp4", { title: "x" }) as { error: string }).error, /being uploaded/);
  clock.now = instant("2026-12-30", "11:30")!;
  await run();
  assert.deepEqual([yt.videos.length, when(await by("a.mp4"))], [0, "2026-12-30 18:00"]);
  clock.now = instant("2026-12-30", "13:30")!;
  await run();
  assert.deepEqual([yt.videos.length, yt.videos[0].publishAt], [1, "2026-12-30T12:30:00.000Z"]);
});

test("used-up allowance for extras waits for the next day and doesn't send the video again", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A", "2026-12-30", "01:00")); put("a.jpg", "jpg");
  yt.units = 0;
  assert.deepEqual((await run()).told, []);
  assert.deepEqual([yt.videos.length, yt.pictures.length], [1, 0]);
  yt.units = 10_000;
  clock.now += 24 * HOUR;
  await run();
  assert.deepEqual([yt.videos.length, yt.pictures.length, (await items())[0].retry], [1, 1, undefined]);
});

test("the page on the PC and the server never both send one file", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A", "2026-12-30", "01:00"));
  const claim = (action: "claim" | "release") => ask({ action, channel: CH, size: 1000 });
  assert.deepEqual(await claim("claim"), { ok: true });
  assert.match((await run()).told[0], /begun from your PC/);
  assert.equal(yt.begun, 0);
  await claim("release");
  assert.match((await claim("claim") as { error: string }).error, /in your Google Drive folder/);
  await save("a.mp4", { title: "A2" });
  assert.equal((await run()).sent, 1);
});

test("what is on the channel already isn't sent again", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("First", "2026-12-30", "01:00")); put("b.mp4", 1100); put("b.txt", say("Second", "2026-12-30", "01:15"));
  yt.videos = [{ id: "old", title: "Elsewhere", size: 1000, privacy: "public" }, { id: "t", title: "second", size: 5, privacy: "public" }];
  const r = await run();
  assert.equal(yt.begun, 0);
  assert.deepEqual([(await by("a.mp4")).skip, r.told.length], [true, 1]);
  assert.match(r.told[0], /"Second": A video with this title/);
  assert.deepEqual((await run()).told, []);
  await save("b.mp4", { again: true });
  assert.equal((await run()).sent, 1);
});

test("an upload that arrived but wasn't written down is recognised", async () => {
  await link();
  put("a.mp4", 1000); put("a.txt", say("A", "2026-12-30", "01:00"));
  let lost = true;
  db.before = (_, patch) => { if (lost && patch.videoId) { db.down = true; throw new Error("gone"); } };
  await run().catch(() => null);
  db.down = false; lost = false; db.before = null;
  clock.now += HOUR;
  assert.equal((await run()).sent, 1);
  assert.deepEqual([yt.videos.length, yt.begun, (await items())[0].videoId], [1, 1, "vid1"]);
});

test("a video taken off at the last moment isn't sent, and can come back", async () => {
  await three();
  clock.now = instant("2026-12-30", "06:00")!;
  const id = `activity-upload-${(await by("a.mp4")).id}`;
  db.before = (at, patch) => { if (at === id && patch.sealed) { db.before = null; db.save(id, { skip: true }, db.records.get(id)!.version); } };
  assert.deepEqual([(await run()).sent, yt.videos.length], [0, 0]);
  assert.equal(when(await by("b.mp4")), "2026-12-30 11:00", "the next one takes its place");
  await act("skip", "a.mp4", { skip: false });
  assert.ok((await by("a.mp4")).slot);
});

test("a withdrawn permission or an unshared folder is said once, and nothing is lost", async () => {
  await three();
  clock.now = instant("2026-12-30", "06:00")!;
  db.tokenError = "invalid_grant";
  assert.match((await run()).told.join(), /Make a new key/);
  assert.deepEqual((await run()).told, []);
  db.tokenError = null;
  const net = db.net(yt);
  const closed = await run({ net: async (c) => (c.url.includes("/drive/") ? { status: 404, text: "", header: () => null } : net(c)) });
  assert.equal(closed.sent, 0);
  assert.equal((await items()).length, 3);
  assert.equal((await run()).sent, 1);
});

test("no permission, key or upload address is readable in the database, its history or the page", async () => {
  await three();
  clock.now = instant("2026-12-30", "06:00")!;
  const cut = new AbortController();
  const net = db.net(yt);
  await run({ signal: cut.signal, net: async (c) => { if (c.method === "PUT") { cut.abort(); return { status: 0, text: "", header: () => null }; } return net(c); } });
  const q = await readQueue();
  assert.ok(q.items.some((i) => i.upload?.url));
  const all = JSON.stringify([...db.records.values()]) + db.history.join() + JSON.stringify(shown(q, CH, clock.now));
  for (const s of ["yt-refresh", CLIENT.secret, "upload_id", "PRIVATE KEY"]) assert.ok(!all.includes(s), s);
  assert.ok(!db.history.join().includes(sealKept(MINE, SERVER).slice(0, 3) + "."));
  assert.deepEqual(shown(q, "UC0000000000000000000000", clock.now).rows, []);
});

test("the marketing pages don't take the upload records for activities", async () => {
  await three();
  const s = shape({ records: [...db.records.values()], days: [], posts: [], readings: [] });
  assert.deepEqual([s.activities.length, s.unreadable], [0, 0]);
});
