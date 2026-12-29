import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { sealKept, SERVER, type Kept } from "../../src/lib/marketing/youtube/connect";
import { PART } from "../../src/lib/marketing/youtube/drive";
import { addPicked, apply, order, readQueue, saveLink, type Picked } from "../../src/lib/marketing/youtube/queue";
import { runUploads, shown } from "../../src/lib/marketing/youtube/run";
import { shape } from "../../src/lib/marketing/store";
import { FakeStore } from "./fake-store";
import { FakeYouTube } from "./fake-youtube";

const CH = "UC1234567890123456789012";
const CLIENT = { id: "123-abc.apps.googleusercontent.com", secret: "not-a-real-secret" };
const KEPT: Kept = { clients: [CLIENT], channels: [{ id: CH, title: "Test", client: CLIENT.id, refresh: "yt-refresh" }], drives: [{ id: "77", client: CLIENT.id, refresh: "drive-refresh" }] };
const NOW = Date.parse("2026-12-29T15:00:00Z");
const real = globalThis.fetch;
let db: FakeStore, yt: FakeYouTube, clock: { now: number };
const ME = "a@example.com";

beforeEach(async () => {
  Object.assign(process.env, { CONNECTIONS_KEY_SECRET: "x".repeat(40), PROGRESS_WRITE_KEY: "k" });
  db = new FakeStore(); yt = new FakeYouTube(); clock = { now: NOW };
  globalThis.fetch = db.fetch;
  await saveLink(() => KEPT, ME);
});
afterEach(() => { globalThis.fetch = real; });

const run = (more: Partial<Parameters<typeof runUploads>[0]> = {}) => {
  const told: string[] = [];
  return runUploads({ net: db.net(yt), now: () => clock.now, wait: async (ms) => { clock.now += ms; }, signal: new AbortController().signal, tell: async (n) => { told.push(...n); }, ...more }).then((r) => ({ ...r, told }));
};
function file(name: string, size: number, mimeType = "video/mp4", text?: string): Picked {
  const id = `id-${name}`, bytes = text === undefined ? Buffer.alloc(size, name) : Buffer.from(text);
  db.files.set(id, { name, mimeType, bytes, md5: `md5-${name}-${bytes.length}` });
  return { id, name, mimeType, size: bytes.length, check: `md5-${name}-${bytes.length}` };
}
const add = (files: Picked[]) => addPicked(CH, "77", files, async (id) => db.files.get(id)!.bytes.toString(), ME);
const items = async () => (await readQueue()).items;
async function edit(patch: object, which: (n: number) => boolean = () => true) {
  const rows = (await items()).filter((_, i) => which(i)).map((i) => ({ id: i.id, version: i.version, patch }));
  return apply(order.parse({ action: "save", rows }), ME, clock.now);
}
const act = async (action: "start" | "back" | "remove") => apply(order.parse({ action, channel: CH, ids: (await items()).map((i) => i.id) }), ME, clock.now);
const READY = { title: "Hello", description: "Words", day: "2026-12-30", time: "20:15", kids: "no", ai: "yes" };
/** Two videos, dated and started. */
async function two() {
  await add([file("a.mp4", 1000), file("b.mp4", 2000)]);
  await edit({ ...READY, title: "First" }, (i) => i === 0);
  await edit({ ...READY, title: "Second", time: "20:30" }, (i) => i === 1);
  assert.deepEqual(await act("start"), { ok: true });
}

test("picked files find their video, and the same file is never on the list twice", async () => {
  const n = await add([file("01-park.mp4", 1000), file("01-park-cover.jpg", 10, "image/jpeg"), file("01-park.hi.srt", 5, "application/x-subrip"), file("01-park-description.txt", 0, "text/plain", "Title: In the park\nDate: 30 Dec 2026\nTime: 8:15 PM\n\nWords\n(AI label on)"), file("notes.pdf", 5, "application/pdf"), file("else.jpg", 5, "image/jpeg")]);
  assert.deepEqual(n, { added: 1, again: 0, other: 2 });
  const [i] = await items();
  assert.deepEqual([i.title, i.day, i.time, i.ai, i.kids, i.picture?.name, i.subtitles?.lang, i.go], ["In the park", "2026-12-30", "20:15", "yes", "", "01-park-cover.jpg", "hi", false]);
  assert.deepEqual(await add([{ ...file("01-park.mp4", 1000), id: "a copy", name: "Copy of 01-park.mp4" }]), { added: 0, again: 1, other: 0 });
  // Taken off and picked again: it starts clean.
  assert.deepEqual(await act("remove"), { ok: true });
  assert.equal((await items()).length, 0);
  assert.equal((await add([file("01-park.mp4", 1000)])).added, 1);
  assert.deepEqual([(await items())[0].title, (await items())[0].picture], ["", undefined]);
});

test("nothing starts before it is complete, and a started video can't be edited", async () => {
  await add([file("a.mp4", 1000)]);
  assert.equal((await act("start")).ok, false);
  await edit({ ...READY, kids: "" });
  assert.equal((await act("start")).ok, false);
  await edit(READY);
  assert.deepEqual(await act("start"), { ok: true });
  assert.equal((await edit({ title: "Other" })).ok, false);
  assert.deepEqual(await act("back"), { ok: true });
  assert.equal((await edit({ title: "Other" })).ok, true);
  assert.equal((await run()).state, "nothing");
  assert.equal(yt.begun, 0);
});

test("the server uploads the list by itself, private and dated, with its extras", async () => {
  await add([file("a.mp4", 1000), file("a.jpg", 10, "image/jpeg"), file("a.srt", 10, "text/plain")]);
  await edit({ ...READY, playlist: "For parents" });
  await act("start");
  const r = await run();
  assert.deepEqual([r.state, r.sent, r.told], ["ran", 1, []]);
  assert.deepEqual(yt.videos.map((v) => [v.title, v.size, v.publishAt, v.privacy]), [["Hello", 1000, "2026-12-30T14:45:00.000Z", "private"]]);
  assert.deepEqual([yt.pictures.length, yt.captions.length, yt.playlistItems.length], [1, 1, 1]);
  const [i] = await items();
  assert.deepEqual([i.videoId, i.go, i.upload, i.problem], ["vid1", false, undefined, undefined]);
  assert.equal((await run()).state, "nothing");
  assert.equal(yt.videos.length, 1);
});

test("a large file goes in parts, and one cut short goes on from there in the next run", async () => {
  const size = PART * 2 + 12345;
  await add([file("big.mp4", size)]);
  await edit(READY);
  await act("start");
  const cut = new AbortController();
  let parts = 0;
  const net = db.net(yt);
  const first = await run({ signal: cut.signal, net: async (c) => { const a = await net(c); if (c.method === "PUT" && ++parts === 1) cut.abort(); return a; } });
  assert.deepEqual([first.sent, yt.videos.length, first.told.length], [0, 0, 0]);
  const [i] = await items();
  assert.ok(i.go && i.upload?.url.includes("upload_id"));
  assert.equal((await run()).sent, 1);
  assert.deepEqual([yt.videos[0].size, yt.begun], [size, 1]);
});

test("a daily limit holds the rest until later, soonest first, and one lost to it is reported", async () => {
  await two();
  yt.limit = 1;
  assert.equal((await run()).sent, 1);
  assert.equal(yt.videos[0].title, "First");
  assert.match((await readQueue()).run.problem[CH], /daily limit/);
  yt.limit = 9;
  assert.equal((await run()).sent, 0, "not tried again at once");
  clock.now += 4 * 3_600_000;
  const r = await run();
  assert.deepEqual([r.sent, r.told], [1, []]);
  assert.equal((await readQueue()).run.problem[CH], "");
  await add([file("c.mp4", 3000)]);
  await edit({ ...READY, title: "Third" }, (n) => n === 2);
  await act("start");
  clock.now = Date.parse("2026-12-30T14:40:00Z");
  const late = await run();
  assert.equal(late.sent, 0);
  assert.match(late.told[0], /"Third".*less than 15 minutes/);
  assert.equal((await run()).state, "nothing", "said once");
});

test("used-up allowance for extras waits for the next day and doesn't send the video again", async () => {
  await add([file("a.mp4", 1000), file("a.jpg", 10, "image/jpeg")]);
  await edit(READY);
  await act("start");
  yt.units = 0;
  assert.deepEqual((await run()).told, []);
  assert.deepEqual([yt.videos.length, yt.pictures.length, (await items())[0].go], [1, 0, true]);
  yt.units = 10_000;
  clock.now += 24 * 3_600_000;
  await run();
  assert.deepEqual([yt.videos.length, yt.pictures.length, (await items())[0].go], [1, 1, false]);
});

test("two runs at once: one works, the other leaves", async () => {
  await two();
  const l = await Promise.all([run(), run()]);
  assert.deepEqual(l.map((r) => r.state).sort(), ["busy", "ran"]);
  assert.equal(yt.videos.length, 2);
  // A run that died without a word: its time ends and the next one goes on.
  await add([file("c.mp4", 3000)]); await edit({ ...READY, title: "Third" }, (n) => n === 2); await act("start");
  db.records.get("activity-upload-run")!.data.until = clock.now + 300_000;
  assert.equal((await run()).state, "busy");
  clock.now += 301_000;
  assert.equal((await run()).sent, 1);
});

test("the page on the PC and the server never both send one file", async () => {
  await add([file("a.mp4", 1000)]);
  await edit(READY);
  const claim = (action: "claim" | "release") => apply(order.parse({ action, channel: CH, size: 1000 }), ME, clock.now);
  assert.deepEqual(await claim("claim"), { ok: true });
  assert.match((await act("start") as { error: string }).error, /begun from your PC/);
  await claim("release");
  assert.deepEqual(await act("start"), { ok: true });
  assert.equal((await claim("claim")).ok, false);
  assert.equal((await readQueue()).claims.length, 0);
  // Claimed in the moment between: the server looks again before it begins.
  db.save("activity-upload-claims", { list: [{ channel: CH, size: 1000, at: clock.now }] }, db.records.get("activity-upload-claims")!.version);
  const r = await run();
  assert.equal(yt.begun, 0);
  assert.match(r.told[0], /begun from your PC/);
});

test("what is on the channel already isn't sent again", async () => {
  await two();
  yt.videos = [{ id: "old", title: "Elsewhere", size: 1000, privacy: "private" }, { id: "t", title: "second", size: 5, privacy: "public" }];
  const r = await run();
  assert.equal(yt.begun, 0);
  assert.match(r.told.join(), /"First": This file is already on the channel.*"Second": A video with this title/);
  await edit({ again: true }, (n) => n === 1);
  await act("start");
  assert.equal((await run()).sent, 1);
});

test("an upload that arrived but wasn't written down is recognised", async () => {
  await add([file("a.mp4", 1000)]);
  await edit(READY);
  await act("start");
  let lost = true;
  // The database answers nothing from the moment the video has arrived.
  db.before = (_, patch) => { if (lost && patch.videoId) { db.down = true; throw new Error("gone"); } };
  await run().catch(() => null);
  db.down = false; lost = false; db.before = null;
  clock.now += 3_600_000;
  assert.equal((await run()).sent, 1);
  assert.deepEqual([yt.videos.length, yt.begun, (await items())[0].videoId], [1, 1, "vid1"]);
});

test("a video taken back at the last moment isn't sent", async () => {
  await add([file("a.mp4", 1000)]);
  await edit(READY);
  await act("start");
  const id = `activity-upload-${(await items())[0].id}`;
  db.before = (at, patch) => { if (at === id && patch.sealed) { db.before = null; db.save(id, { go: false }, db.records.get(id)!.version); } };
  const r = await run();
  assert.deepEqual([r.sent, yt.videos.length, r.told, (await items())[0].go], [0, 0, [], false]);
});

test("a pause holds the server too, and a file changed in Drive is refused", async () => {
  await two();
  db.save("activity-upload-x", {}, 0);
  db.records.set("controls", { id: "controls", version: 1, updated_at: "", data: { paused: true } });
  assert.equal((await run()).sent, 0);
  assert.equal(yt.begun, 0);
  db.records.delete("controls");
  db.files.get("id-a.mp4")!.md5 = "other";
  db.files.delete("id-b.mp4");
  assert.match((await run()).told.join(), /"First": The file in Google Drive was changed.*"Second": The file is no longer in Google Drive/);
  assert.equal(yt.begun, 0);
});

test("a withdrawn permission is said once, and nothing is lost", async () => {
  await two();
  db.tokenError = "invalid_grant";
  assert.match((await run()).told.join(), /Connect the channel again/);
  assert.deepEqual((await run()).told, []);
  db.tokenError = null;
  assert.equal((await run()).sent, 2);
});

test("no permission, key or upload address is readable in the database, its history or the page", async () => {
  await two();
  const cut = new AbortController();
  const net = db.net(yt);
  await run({ signal: cut.signal, net: async (c) => { if (c.method === "PUT") { cut.abort(); return { status: 0, text: "", header: () => null }; } return net(c); } });
  const q = await readQueue();
  assert.ok(q.items.some((i) => i.upload?.url));
  const all = JSON.stringify([...db.records.values()]) + db.history.join() + JSON.stringify(shown(q, CH, clock.now));
  for (const s of ["yt-refresh", "drive-refresh", CLIENT.secret, "upload_id"]) assert.ok(!all.includes(s), s);
  assert.ok(!db.history.join().includes(sealKept(KEPT, SERVER).slice(0, 3) + "."));
  assert.deepEqual(shown(q, "UC0000000000000000000000", clock.now).rows, []);
});

test("the marketing pages don't take the upload records for activities", async () => {
  await two();
  const s = shape({ records: [...db.records.values()], days: [], posts: [], readings: [] });
  assert.deepEqual([s.activities.length, s.unreadable], [0, 0]);
});
