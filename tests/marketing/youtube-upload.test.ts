import assert from "node:assert/strict";
import { test } from "node:test";
import { allowanceBack, belongsTo, cells, findOn, instant, inIndia, metadata, missing, newRow, readDay, readTable, readText, readTime, rowInstant, sayTime, spread, subtitleLanguage, type Row } from "../../src/lib/marketing/youtube/list";
import { Halt, onChannel, received, Refused, sendExtras, sendVideo, Stopped, whole, wrongSchedule, type Deps } from "../../src/lib/marketing/youtube/upload";
import { FakeYouTube } from "./fake-youtube";

const CH = "UC1234567890123456789012";
const NOW = Date.parse("2026-12-29T15:00:00Z");
const FILE = new Blob(["0123456789".repeat(100)]);
const row = (more: Partial<Row> = {}): Row => ({ ...newRow(CH, "abc", { name: "a.mp4", size: FILE.size }), title: "Hello", description: "Words", day: "2026-12-30", time: "20:15", kids: "no", ai: "yes", ...more });
const rig = (yt = new FakeYouTube(), now = NOW) => {
  const clock = { now };
  const d: Deps = { net: yt.answer, token: async () => "good", now: () => clock.now, wait: async (ms) => { clock.now += ms; } };
  const saved: (Row["upload"])[] = [];
  let looked = 0;
  const on = { save: async (u: Row["upload"]) => { saved.push(u); }, recheck: async () => { looked++; }, progress: () => {} };
  return { yt, d, clock, saved, on, looked: () => looked, go: (r = row(), signal = new AbortController().signal) => sendVideo(d, r, whole(FILE), on, signal) };
};

test("times are India time, whatever the computer's clock", () => {
  assert.equal(new Date(instant("2026-12-30", "20:15")!).toISOString(), "2026-12-30T14:45:00.000Z");
  assert.equal(new Date(instant("2027-01-01", "02:00")!).toISOString(), "2026-12-31T20:30:00.000Z");
  assert.deepEqual(inIndia(Date.parse("2026-12-31T20:30:00Z")), { day: "2027-01-01", time: "02:00" });
  assert.equal(sayTime(instant("2026-12-30", "20:15")!), "Wed 30 Dec, 8:15 PM");
  for (const [d, t] of [["2026-02-30", "10:00"], ["2026-12-30", "24:00"], ["", "10:00"], ["2026-12-30", ""]]) assert.equal(instant(d, t), null);
});

test("dates are spread in order, without past times or ones the channel already uses", () => {
  const taken = new Set([instant("2026-12-30", "11:00")!]);
  assert.deepEqual(spread(4, "2026-12-29", ["18:00", "11:00", "20:40"], 1, NOW, taken), [
    { day: "2026-12-30", time: "18:00" }, { day: "2026-12-30", time: "20:40" }, { day: "2026-12-31", time: "11:00" }, { day: "2026-12-31", time: "18:00" },
  ]);
  const fifty = spread(50, "2026-12-30", ["11:00", "18:00"], 1, NOW);
  assert.equal(fifty.length, 50);
  assert.equal(fifty.at(-1)!.day, "2027-01-23");
  assert.deepEqual(spread(2, "2026-12-30", ["11:00"], 7, NOW).map((s) => s.day), ["2026-12-30", "2027-01-06"]);
  assert.deepEqual(spread(3, "2026-12-30", [], 1, NOW), []);
});

test("nothing is ready until its time is ahead and the owner's two statements are made", () => {
  assert.deepEqual(missing(row(), NOW), []);
  assert.deepEqual(missing(row({ day: "2026-12-29", time: "20:00" }), NOW), ["That time has passed"]);
  assert.deepEqual(missing(row({ day: "2026-12-29", time: "20:40" }), NOW), ["That time is less than 15 minutes away"]);
  assert.deepEqual(missing(row({ kids: "", ai: "" }), NOW), ["Say whether it is made for kids", "Say whether it has realistic AI content"]);
  assert.deepEqual(missing(row({ day: "", time: "" }), NOW), ["Choose a date and time"]);
  assert.deepEqual(missing(row({ day: "", time: "", hold: true }), NOW), []);
  assert.deepEqual(missing(row({ title: "x".repeat(101) }), NOW), ["The title is 1 characters too long"]);
  assert.equal(missing(row({ found: { id: "v", title: "Hello", same: "title" } }), NOW).length, 1);
  assert.equal(missing(row({ found: { id: "v", title: "Hello", same: "title" }, again: true }), NOW).length, 0);
  assert.equal(missing(row({ found: { id: "v", title: "Hello", same: "file" }, again: true }), NOW).length, 1);
});

test("a video is always sent as private, with YouTube's own schedule", () => {
  const m = metadata(row({ tags: "#one, two words, one" }));
  assert.deepEqual(m.status, { privacyStatus: "private", publishAt: "2026-12-30T14:45:00.000Z", selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
  assert.deepEqual(m.snippet.tags, ["one", "two words"]);
  assert.ok(!("publishAt" in metadata(row({ hold: true })).status));
  assert.throws(() => metadata(row({ day: "" })));
});

test("pictures and texts find the videos they are named after", () => {
  const v = ["01-same-argument-en-youtube-short.mp4", "01-same-argument-en-youtube-wide.mp4", "01-same-argument-hi-youtube-wide.mp4", "02-one.mp4", "10-one.mp4"];
  assert.deepEqual(belongsTo("01-same-argument-en-youtube-description.txt", v), v.slice(0, 2));
  assert.deepEqual(belongsTo("01-same-argument-en-youtube-wide-cover.jpg", v), [v[1]]);
  assert.deepEqual(belongsTo("02-one.srt", v), ["02-one.mp4"]);
  assert.deepEqual(belongsTo("02-one.hi.srt", v), ["02-one.mp4"]);
  assert.deepEqual(belongsTo("1.jpg", v), []);
  assert.deepEqual(belongsTo("holiday.jpg", v), []);
  assert.equal(subtitleLanguage("02-one.hi.srt"), "hi");
  assert.equal(subtitleLanguage("02-one-hi-subtitles.srt"), "hi");
  assert.equal(subtitleLanguage("02-one.srt"), "en");
});

test("a text file gives title, description and label, and leaves the poster's note out", () => {
  const r = readText("Title: Every evening, the same argument? Change it\r\n\r\nStart here: https://waysofwise.com/?a=b\r\n\r\nYour child wants the phone.\r\n\r\n#parenting\r\n\r\n(AI label on)\r\n");
  assert.deepEqual(r, { details: { title: "Every evening, the same argument? Change it", ai: "yes", description: "Start here: https://waysofwise.com/?a=b\n\nYour child wants the phone.\n\n#parenting" }, unread: [] });
  assert.deepEqual(readText("Title: A\nDate: 30/12/2026\nTime: 8:15 PM\nMade for kids: no\nTags: a, b\nDescription: Hi\nthere").details, { title: "A", day: "2026-12-30", time: "20:15", kids: "no", tags: "a, b", description: "Hi\nthere" });
  assert.deepEqual(readText("Date: tomorrow\nHello").unread, ['the date "tomorrow"']);
});

test("a pasted sheet is read by its first row, with several lines in one cell", () => {
  const t = readTable('File\tTitle\tDescription\tDate\tTime\tMade for kids\na.mp4\tOne\t"Line 1\nLine ""2"""\t30 Dec 2026\t8:15 PM\tNo\nb\tTwo\t\t2026-13-40\t11:00\tmaybe');
  assert.ok(t.ok);
  assert.deepEqual(t.rows[0], { file: "a.mp4", details: { title: "One", description: 'Line 1\nLine "2"', day: "2026-12-30", time: "20:15", kids: "no" } });
  assert.deepEqual(t.rows[1].details, { title: "Two", time: "11:00" });
  assert.equal(t.unread.length, 2);
  assert.deepEqual(cells('a,"b,c"\n1,2\n'), [["a", "b,c"], ["1", "2"]]);
  assert.equal(readTable("Title\nOne").ok, false);
  assert.deepEqual(["8:15 PM", "12:05 am", "20.15", "7 pm", "25:00", "13:00 PM"].map(readTime), ["20:15", "00:05", "20:15", "19:00", null, null]);
  assert.deepEqual(["30-12-2026", "31/02/2026", "Wed 30 December 2026"].map(readDay), ["2026-12-30", null, "2026-12-30"]);
});

test("the free allowance starts again at midnight in California", () => {
  assert.equal(sayTime(allowanceBack(NOW)), "Wed 30 Dec, 1:30 PM");
  assert.equal(sayTime(allowanceBack(Date.parse("2026-07-01T06:59:00Z"))), "Wed 1 Jul, 12:30 PM");
});

test("a video goes up once, and its address is written down before any of it is sent", async () => {
  const r = rig();
  const v = await r.go();
  assert.equal(r.yt.videos.length, 1);
  assert.equal(r.yt.videos[0].size, FILE.size);
  assert.match(r.saved[0]!.url, /upload_id=s1/);
  assert.equal(wrongSchedule(row(), v), null);
  assert.equal(r.yt.videos[0].publishAt, "2026-12-30T14:45:00.000Z");
});

test("a broken connection goes on from the byte YouTube has", async () => {
  const r = rig();
  r.yt.breaks = [{ bytes: 300 }, { bytes: 0 }, { bytes: 450 }];
  await r.go();
  assert.equal(r.yt.begun, 1);
  assert.deepEqual(r.yt.videos.map((v) => v.size), [1000]);
});

test("when the last answer is lost the video isn't sent a second time", async () => {
  const r = rig();
  r.yt.breaks = [{ bytes: 1000 }];
  const v = await r.go();
  assert.equal(v.id, "vid1");
  assert.equal(r.yt.videos.length, 1);
});

test("a page that was closed halfway goes on, or finds that the video had arrived", async () => {
  const first = rig();
  const stop = new AbortController();
  first.yt.breaks = [{ bytes: 400 }];
  first.d.wait = async () => stop.abort();
  first.d.net = async (c) => { const a = await first.yt.answer(c); if (a.status === 0) stop.abort(); return a; };
  await assert.rejects(first.go(row(), stop.signal), Stopped);
  const later = rig(first.yt);
  await later.go(row({ upload: first.saved[0] }));
  assert.equal(first.yt.begun, 1);
  assert.equal(first.yt.videos.length, 1);
  await rig(first.yt).go(row({ upload: first.saved[0] }));
  assert.equal(first.yt.videos.length, 1);
});

test("an address YouTube has forgotten is begun again only after a look at the channel", async () => {
  const r = rig();
  await r.go();
  r.yt.forgetSessions = true;
  await assert.rejects(sendVideo(r.d, row({ upload: r.saved[0] }), whole(FILE), { ...r.on, recheck: async () => { if (findOn(row(), await onChannel(r.d, CH))?.same === "file") throw new Refused("there"); } }, new AbortController().signal), /there/);
  assert.equal(r.yt.videos.length, 1);
});

test("a time that comes too close is refused, also for an upload that was begun earlier", async () => {
  const late = rig(new FakeYouTube(), instant("2026-12-30", "20:10")!);
  await assert.rejects(late.go(), Refused);
  assert.equal(late.yt.begun, 0);
  const r = rig();
  r.yt.breaks = [{ bytes: 200 }];
  r.d.wait = async () => {};
  const net = r.d.net;
  r.d.net = async (c) => { const a = await net(c); if (a.status === 0) r.clock.now = instant("2026-12-30", "20:14")!; return a; };
  await assert.rejects(r.go(), /Its time came/);
  assert.equal(r.yt.videos.length, 0);
  assert.equal(r.saved.at(-1), undefined);
});

test("a daily limit stops the list and says when to go on", async () => {
  const r = rig();
  r.yt.limit = 0;
  await assert.rejects(r.go(), (e) => e instanceof Halt && /daily upload limit/.test(e.message));
  const none = rig();
  none.yt.units = 0;
  none.yt.videos = [];
  const sent: Row["sent"][] = [];
  await assert.rejects(sendExtras(none.d, { ...row({ picture: { name: "a.jpg", blob: FILE }, playlist: "For parents" }), videoId: "v1" }, [{ id: "PL1", title: "For parents" }], async (s) => { sent.push(s); }, new AbortController().signal), Halt);
  assert.match(String(sent.at(-1)!.picture), /Wed 30 Dec, 1:30 PM/);
  assert.equal(sent.at(-1)!.playlist, undefined);
});

test("no connection ends as a stop, never as a finished or a doubled upload", async () => {
  const r = rig();
  r.yt.down = true;
  await assert.rejects(r.go(), Halt);
  await assert.rejects(received(r.d, "https://www.googleapis.com/x?upload_id=s1", 10), Halt);
  await assert.rejects(onChannel(r.d, CH), Halt);
});

test("the extras are added once, and one that fails doesn't stop the others", async () => {
  const r = rig();
  const lists = [{ id: "PL1", title: "For parents" }];
  let kept: Row["sent"];
  const full = { ...row({ picture: { name: "a.jpg", blob: FILE }, subtitles: { name: "a.srt", blob: FILE, lang: "hi" }, playlist: "Nothing like it" }), videoId: "v1" };
  const save = async (s: Row["sent"]) => { kept = s; };
  await sendExtras(r.d, full, lists, save, new AbortController().signal);
  assert.equal(kept!.picture, true);
  assert.equal(kept!.subtitles, true);
  assert.match(String(kept!.playlist), /no playlist/);
  await sendExtras(r.d, { ...full, playlist: "for parents", sent: kept }, lists, save, new AbortController().signal);
  await sendExtras(r.d, { ...full, playlist: "for parents", sent: { playlist: "lost", subtitles: "lost", picture: true } }, lists, save, new AbortController().signal);
  assert.deepEqual([r.yt.pictures.length, r.yt.captions, r.yt.playlistItems.length], [1, [{ videoId: "v1", language: "hi" }], 1]);
});

test("the channel is looked at before anything goes up, and only an empty channel may have no list", async () => {
  const r = rig();
  r.yt.videos = [{ id: "x", title: "HELLO ", size: 5, privacy: "private", publishAt: "2027-01-01T05:30:00Z" }, { id: "y", title: "Other", size: FILE.size, privacy: "public" }];
  const there = await onChannel(r.d, CH);
  assert.equal(findOn(row(), there)?.same, "file");
  assert.equal(findOn(row({ file: { name: "a.mp4", size: 7 } }), there)?.same, "title");
  assert.equal(findOn(row({ file: { name: "a.mp4", size: 7 }, title: "New" }), there), undefined);
  assert.equal(there[0].publishAt, rowInstant(row({ day: "2027-01-01", time: "11:00" })));
  r.yt.noList = true;
  assert.deepEqual(await onChannel(r.d, CH), []);
  r.d.token = async () => "old";
  await assert.rejects(onChannel(r.d, CH), Halt);
});

test("a wrong date or a public video is said, from YouTube's own answer", () => {
  assert.match(wrongSchedule(row(), { id: "v", status: { privacyStatus: "private" } })!, /without its date/);
  assert.match(wrongSchedule(row(), { id: "v", status: { privacyStatus: "private", publishAt: "2026-12-30T20:15:00Z" } })!, /Thu 31 Dec, 1:45 AM/);
  assert.match(wrongSchedule(row(), { id: "v", status: { privacyStatus: "public" } })!, /public already/);
  assert.equal(wrongSchedule(row({ hold: true }), { id: "v", status: { privacyStatus: "private" } }), null);
});
