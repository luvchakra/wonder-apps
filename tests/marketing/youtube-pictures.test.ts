import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { createRequire } from "node:module";
import { afterEach, beforeEach, test } from "node:test";
import { zipSync } from "fflate";
import { makeSessionToken } from "../../src/lib/dashboard/tokens";
import { cookieNames } from "../../src/lib/dashboard/config";
import { PREVIEW, pictureType } from "../../src/lib/marketing/youtube/drive";
import { lengthKind, sayKind } from "../../src/lib/marketing/youtube/list";
import { order, readQueue, saveLink } from "../../src/lib/marketing/youtube/queue";
import { choices, obey, runUploads, shown } from "../../src/lib/marketing/youtube/run";
import type { Call } from "../../src/lib/marketing/youtube/upload";
import { FakeStore } from "./fake-store";
import { FakeYouTube } from "./fake-youtube";

/** The picture beside each video of the linked folder, and whether it is a Short. */
const CH = "UC1234567890123456789012";
const CLIENT = { id: "123-abc.apps.googleusercontent.com", secret: "not-a-real-secret" };
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const MINE = { clients: [CLIENT], channels: [{ id: CH, title: "Test", client: CLIENT.id, refresh: "yt-refresh" }] };
const NOW = Date.parse("2026-12-29T15:00:00Z");
const ROOT = "root-folder-0001", LIVE = "live-0001", PLACE = "not-live-0001";
const ME = "a@example.com";
const LINK = "https://lh3.googleusercontent.com/drive-storage/made-up=s220";
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const UPRIGHT = { width: 1080, height: 1920, durationMillis: "42500" };
const real = globalThis.fetch;
const headers = createRequire(import.meta.url)("next/headers") as { cookies: unknown };
const realCookies = headers.cookies;
let db: FakeStore, yt: FakeYouTube, now: number, session: string | null;

beforeEach(async () => {
  Object.assign(process.env, { CONNECTIONS_KEY_SECRET: "x".repeat(40), PROGRESS_WRITE_KEY: "k", DASHBOARD_SESSION_SECRET: "s".repeat(40), DASHBOARD_ALLOWED_EMAILS: ME });
  db = new FakeStore(); yt = new FakeYouTube(); now = NOW;
  yt.clock = () => now;
  session = makeSessionToken(ME);
  headers.cookies = async () => ({ get: (n: string) => (session && n === cookieNames().session ? { value: session } : undefined) });
  // The route uses the real network function, so Drive's stand-in answers as the web does.
  globalThis.fetch = (async (u: unknown, o?: RequestInit) => {
    if (!/\/drive\//.test(new URL(String(u)).pathname) && !db.previews.has(String(u))) return db.fetch(String(u), o);
    const a = await db.net(yt)({ method: "GET", url: String(u), headers: o?.headers as Record<string, string> } as Call);
    const to = a.header("Location");
    return new Response(a.blob ?? a.text, { status: a.status, headers: { "Content-Type": a.blob ? "application/octet-stream" : "application/json", ...(to ? { Location: to } : {}) } });
  }) as typeof fetch;
  for (const [name, id, parent] of [["Uploads", ROOT, ""], ["Not live", PLACE, ROOT], ["Live", LIVE, ROOT]]) db.files.set(id, { name, mimeType: "application/vnd.google-apps.folder", bytes: Buffer.alloc(0), md5: "", parent });
  await saveLink(() => ({ ...MINE, reader: { email: "reader@test-project.iam.gserviceaccount.com", key: privateKey } }), ME);
  await ask({ action: "link", channel: CH, folder: ROOT, times: ["11:00", "18:00"], kids: "no", ai: "yes" });
});
afterEach(() => { globalThis.fetch = real; headers.cookies = realCookies; });

const opts = () => ({ net: db.net(yt), now: () => now, wait: async (ms: number) => { now += ms; } });
const run = () => runUploads({ ...opts(), signal: new AbortController().signal, tell: async () => {} });
const ask = (o: object) => obey(order.parse(o), ME, MINE, opts());
function put(name: string, what: number | string | Buffer, more: { video?: object; preview?: string } = {}) {
  const bytes = typeof what === "number" ? Buffer.alloc(what, name) : Buffer.from(what);
  const id = `id-${name}`.replace(/[^\w-]/g, "_").padEnd(12, "0");
  db.files.set(id, { name, mimeType: /mp4$/.test(name) ? "video/mp4" : /zip$/.test(name) ? "application/zip" : /jpg$/.test(name) ? "image/jpeg" : "text/plain", bytes, md5: createHash("md5").update(bytes).digest("hex"), parent: PLACE, ...more });
  return id;
}
const by = async (name: string) => (await readQueue()).items.find((i) => i.file.name === name)!;
const row = (id: string) => db.records.get(`activity-upload-${id}`)!;
async function get(name: string, what = "preview") {
  const { GET } = await import("../../src/app/api/dashboard/marketing/youtube/queue/route");
  return GET(new Request(`https://example.com/api/dashboard/marketing/youtube/queue?channel=${CH}&file=${(await by(name)).id}&what=${what}`));
}

test("YouTube's rule for Shorts, at its edges", () => {
  const kind = (width?: number, height?: number, ms?: number) => lengthKind({ width, height, ms });
  assert.deepEqual([kind(1080, 1920, 42_000), kind(1080, 1080, 180_000), kind(1080, 1920, 180_000)], ["short", "short", "short"]);
  assert.deepEqual([kind(1080, 1920, 180_001), kind(1081, 1080, 10_000), kind(1920, 1080, 725_000)], ["long", "long", "long"]);
  assert.deepEqual([kind(1920, 1080), kind(undefined, undefined, 200_000), kind(1080, undefined, 200_000)], ["long", "long", "long"], "one fact settles it");
  assert.deepEqual([lengthKind(undefined), kind(), kind(1080, 1920), kind(undefined, undefined, 42_000), kind(1080, undefined, 42_000)], [null, null, null, null, null], "never a guess");
  const why = (width?: number, height?: number, ms?: number) => sayKind({ width, height, ms }).why;
  assert.deepEqual([why(1080, 1920, 42_900), why(1920, 1080, 725_000), why(1920, 1080), why(undefined, undefined, 3_725_000)], ["Short: upright, 0:42", "Long video: wide, 12:05", "Long video: wide", "Long video: 1:02:05, over 3 minutes"]);
  assert.deepEqual([why(1080, 1080, 180_000), why(1080, 1920, 180_020)], ["Short: square, 3:00", "Long video: upright, 3:01, over 3 minutes"]);
  assert.deepEqual([sayKind(undefined).label, sayKind({ width: 1, height: 2 }).label], ["Shape not known yet", "Length not known yet"]);
});

test("shape and length come with the listing, also later, and then change nothing else", async () => {
  const id = put("a short wide.mp4", 1000, { video: { width: 0, height: 0 } });
  put("a short wide.txt", "Title: From the file\n\nWords");
  await run();
  const i = await by("a short wide.mp4");
  assert.deepEqual([i.shape, lengthKind(i.shape)], [undefined, null], "its name says nothing");
  await ask({ action: "save", id: i.id, version: i.version, patch: { title: "Mine", day: "2027-01-03", time: "20:15" } });
  const before = structuredClone(row(i.id));
  db.files.get(id)!.video = UPRIGHT;
  db.asked = [];
  await run();
  const after = row(i.id);
  assert.deepEqual(after.data, { ...before.data, shape: { width: 1080, height: 1920, ms: 42_500 } });
  assert.equal(after.version, before.version + 1);
  assert.ok(db.asked.every((x) => x.startsWith("list")), "no request of its own");
  await run();
  assert.equal(row(i.id).version, after.version, "saved once");
  // Drive says nothing for a moment: what is known of the same content stays. Another content has its own.
  delete db.files.get(id)!.video;
  put("a short wide.txt", "Title: Newer\n\nOther words");
  await run();
  assert.deepEqual([(await by("a short wide.mp4")).description, lengthKind((await by("a short wide.mp4")).shape)], ["Other words", "short"]);
  put("a short wide.mp4", 1001);
  await run();
  assert.equal((await by("a short wide.mp4")).shape, undefined);
});

test("a record from before opens, and one that is posted and moved to Live gets its label too", async () => {
  const id = put("a.mp4", 1000); put("a.txt", "Title: A\nDate: 2026-12-30\nTime: 01:00\n\nWords");
  await run();
  now = Date.parse("2026-12-29T20:00:00Z");
  await run();
  const i = await by("a.mp4");
  assert.deepEqual([yt.videos.length, i.live, db.files.get(id)!.parent], [1, true, LIVE]);
  delete row(i.id).data.shape;
  assert.equal((await by("a.mp4")).shape, undefined);
  row(i.id).data.shape = { width: "odd" };
  assert.equal((await by("a.mp4")).shape, undefined, "never a reason to stop");
  const before = structuredClone(row(i.id).data);
  db.files.get(id)!.video = UPRIGHT;
  await run();
  assert.deepEqual(row(i.id).data, { ...before, shape: { width: 1080, height: 1920, ms: 42_500 } });
  assert.equal(yt.videos.length, 1);
});

test("the preview: only signed in, only the picture's bytes, kept by the browser alone", async () => {
  put("a.mp4", 1000, { preview: LINK });
  db.previews.set(LINK, { bytes: JPG });
  await run();
  const res = await get("a.mp4");
  assert.deepEqual([res.status, res.headers.get("Content-Type"), res.headers.get("X-Content-Type-Options")], [200, "image/jpeg", "nosniff"]);
  assert.match(res.headers.get("Cache-Control")!, /^private, max-age=\d+$/);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), JPG);
  assert.ok(db.asked.includes("preview lh3.googleusercontent.com Bearer good"));
  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]);
  assert.deepEqual([pictureType(webp), pictureType(Buffer.from("RIFF1234WAVE")), pictureType(Buffer.alloc(0))], ["image/webp", null, null]);
  session = null;
  db.asked = [];
  assert.equal((await get("a.mp4")).status, 401);
  assert.deepEqual(db.asked, []);
});

test("the preview: a foreign host never gets the key, whether linked or sent on to", async () => {
  const id = put("a.mp4", 1000, { preview: LINK });
  await run();
  for (const bad of ["https://pictures.example/x", "http://lh3.googleusercontent.com/x", "https://lh3.googleusercontent.com.evil.example/x", "https://1.2.3.4.bc.googleusercontent.com/x", "https://lh3.googleusercontent.com:8443/x", "https://a@lh3.googleusercontent.com/x", "nonsense"]) {
    if (URL.canParse(bad)) db.previews.set(new URL(bad).href, { bytes: JPG });
    db.files.get(id)!.preview = bad;
    db.asked = [];
    assert.equal((await get("a.mp4")).status, 404, bad);
    db.files.get(id)!.preview = LINK;
    db.previews.set(LINK, { status: 302, to: bad });
    assert.equal((await get("a.mp4")).status, 404, `sent on to ${bad}`);
    assert.deepEqual(db.asked.filter((x) => !x.startsWith("preview lh3.googleusercontent.com Bearer")), [], bad);
    assert.equal(db.asked.length, 1, bad);
  }
  db.previews.set("https://lh4.googleusercontent.com/y", { bytes: JPG });
  db.previews.set(LINK, { status: 302, to: "https://lh4.googleusercontent.com/y" });
  assert.equal((await get("a.mp4")).status, 200);
});

test("the preview: too large, no picture, refused, none yet, or in a zip is simply none", async () => {
  const id = put("a.mp4", 1000, { preview: LINK });
  put("two.zip", Buffer.from(zipSync({ "packed.mp4": new Uint8Array(900) }, { level: 0 })), { preview: LINK, video: UPRIGHT });
  await run();
  for (const p of [{ bytes: Buffer.concat([JPG, Buffer.alloc(PREVIEW.most)]) }, { bytes: Buffer.from("<svg onload=x>") }, { status: 403 }, { status: 404 }]) {
    db.previews.set(LINK, p);
    assert.equal((await get("a.mp4")).status, 404);
  }
  db.previews.set(LINK, { bytes: JPG });
  db.asked = [];
  assert.equal((await get("packed.mp4")).status, 404);
  assert.deepEqual(db.asked, []);
  assert.equal((await by("packed.mp4")).shape, undefined);
  delete db.files.get(id)!.preview;
  assert.equal((await get("a.mp4")).status, 404);
  const rows = shown(await readQueue(), CH, now).rows;
  assert.deepEqual(rows.map((r) => [r.file.name, r.preview]), [["a.mp4", true], ["packed.mp4", false]]);
  assert.ok(!JSON.stringify(rows).includes(id), "the page never gets a file's place");
});

test("a preview is never sent to YouTube, saved, offered as a thumbnail or counted as one", async () => {
  put("a.mp4", 1000, { preview: LINK, video: UPRIGHT }); put("a.txt", "Title: A\nDate: 2026-12-30\nTime: 01:00\n\nWords");
  put("b.mp4", 1100, { preview: LINK });
  db.previews.set(LINK, { bytes: JPG });
  await run();
  assert.equal((await get("a.mp4")).status, 200);
  now += 3_600_000;
  await run();
  assert.deepEqual([yt.videos.length, yt.pictures], [1, []]);
  const [a, b] = [await by("a.mp4"), await by("b.mp4")];
  assert.deepEqual([a.picture, a.sent?.picture, b.picture, b.videoId], [undefined, undefined, undefined, undefined]);
  assert.equal(shown(await readQueue(), CH, now).rows.find((r) => r.id === b.id)!.ready, false);
  assert.deepEqual((await choices(await readQueue(), CH, db.net(yt))).pictures, []);
  const all = JSON.stringify([...db.records.values()]) + db.history.join();
  assert.ok(!all.includes("lh3.") && !all.includes("thumbnail"));
});
