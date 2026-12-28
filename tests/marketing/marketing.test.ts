import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { best, byWeekday, growth, kept, needsYou, overdue, postOf, trend, weekly } from "@/lib/marketing/analysis";
import { addDays } from "@/lib/dashboard/window";
import { banks, monthDays, onHold, partsOf, progressOf, slots, topics } from "@/lib/marketing/calendar";
import { parseFeed, readChannel, ReadProblem } from "@/lib/marketing/read";
import { heldBy, weekStart } from "@/lib/marketing/rules";
import { activity, change, defaultAccount, defaultControls, parseChannel, settledStatus, type Activity } from "@/lib/marketing/schema";
import { moved, shape, withKnown, type Day, type StoredActivity, type StoredPost } from "@/lib/marketing/store";
import { answerRows, channelRows } from "@/lib/marketing/channels";
import { videoRows, videoTally } from "@/lib/marketing/videos";

const UC = "UCaaaaaaaaaaaaaaaaaaaaaa";
const act = (o: Partial<StoredActivity> = {}): StoredActivity => ({ id: "a", version: 1, app: "wonderworks", platform: "youtube", kind: "post", title: "T", text: "Words", where: "", day: "2026-12-28", time: "18:30", status: "approved", link: "", result: "", ...o });
const acc = { ...defaultAccount("wonderworks"), mode: "on" as const, perDay: 2, perWeek: 3 };
const post = (o: Partial<StoredPost>): StoredPost => ({ app: "wonderworks", platform: "youtube", readAt: "", id: "v", title: "V", url: "", at: "2026-12-28T10:00:00Z", kind: "Video", views: 1, likes: 0, comments: null, reach: null, saves: null, shares: null, ...o });
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("channel links and names are read, anything else is refused", () => {
  assert.equal(parseChannel("youtube", `https://www.youtube.com/channel/${UC}`)?.channelId, UC);
  assert.equal(parseChannel("youtube", "https://youtube.com/@Some-Name/videos")?.handle, "@Some-Name");
  assert.equal(parseChannel("instagram", "https://www.instagram.com/Some.Name/?hl=en")?.url, "https://www.instagram.com/some.name/");
  for (const bad of ["https://evil.example/@x/..", "https://www.youtube.com/watch?v=abc", "javascript:alert(1)", "a b"]) assert.equal(parseChannel("youtube", bad), null, bad);
  assert.equal(parseChannel("instagram", "https://instagram.com.evil.example/x"), null);
});

test("an approved activity inside the rules may go out", () => {
  const a = act();
  assert.deepEqual(heldBy(a, defaultControls, acc, [a]), []);
});

test("each control holds an activity", () => {
  const a = act();
  const why = (x: StoredActivity, c = {}, s = {}, all: StoredActivity[] = [x]) => heldBy(x, { ...defaultControls, ...c }, { ...acc, ...s }, all).join();
  assert.match(why(a, { paused: true }), /paused/);
  assert.match(why(a, {}, { mode: "off" }), /YouTube is off/);
  assert.match(why(act({ status: "planned" })), /approval/);
  assert.equal(why(act({ status: "planned" }), { approval: false }), "");
  assert.match(why(a, { days: [0] }), /Monday/);
  assert.match(why(act({ time: "22:00" })), /Outside/);
});

test("limits count what comes first, done or planned, and leave course videos out", () => {
  const first = act({ id: "1", time: "10:00", status: "done" });
  const second = act({ id: "2", time: "11:00", status: "planned" });
  const third = act({ id: "3", time: "12:00" });
  assert.match(heldBy(third, defaultControls, acc, [first, second, third]).join(), /2 a day/);
  assert.deepEqual(heldBy(third, defaultControls, acc, [{ ...first, kind: "lesson" }, second, third]), []);
  assert.deepEqual(heldBy(third, defaultControls, acc, [{ ...first, app: "wonderhome" }, second, third]), []);
  const later = act({ id: "4", day: "2027-01-03" });
  assert.match(heldBy(later, defaultControls, acc, [first, second, third, later]).join(), /3 a week/);
  assert.deepEqual(heldBy({ ...later, day: "2027-01-04" }, defaultControls, acc, [first, second, third]), []);
  assert.equal(weekStart("2027-01-03"), "2026-12-28");
});

test("approval belongs to the wording it was given for", () => {
  const before: Activity = act();
  assert.equal(settledStatus(act({ day: "2026-12-30", result: "x" }), before), "approved");
  assert.equal(settledStatus(act({ text: "Other words" }), before), "planned");
  assert.equal(settledStatus(act(), null), "planned");
  assert.equal(settledStatus(act(), act({ status: "planned" })), "planned");
});

test("a plan needs a date, links are https only, and the account form can't set the channel id", () => {
  assert.equal(activity.safeParse(act({ day: "" })).success, false);
  assert.equal(activity.safeParse(act({ day: "", status: "idea" })).success, true);
  assert.equal(activity.safeParse(act({ link: "javascript:alert(1)" })).success, false);
  const r = change.parse({ action: "account", app: "wonderworks", platform: "youtube", version: 0, account: { link: "", mode: "off", perDay: 1, perWeek: 1, goal: 0, note: "", channelId: UC } });
  assert.equal("channelId" in (r as { account: object }).account, false);
  assert.equal("ready" in change.parse({ action: "account", app: "wonderworks", platform: "youtube", version: 0, account: { link: "", mode: "off", perDay: 1, perWeek: 1, goal: 0, note: "", ready: 9 } } as const), false);
});

test("unreadable rules pause everything instead of allowing it", () => {
  const s = shape({ records: [{ id: "controls", version: 4, updated_at: "", data: { paused: "no" } }], days: [], posts: [], readings: [] });
  assert.equal(s.controls.paused, true);
  assert.equal(s.controls.version, 4);
  assert.equal(s.unreadable, 1);
  assert.equal(shape({ records: [], days: [], posts: [], readings: [] }).controls.paused, false);
});

const FEED = `<?xml version="1.0"?><feed xmlns:yt="x"><title>C</title><entry><yt:videoId>abc_DEF-123</yt:videoId><title>Cats &amp; dogs</title><published>2026-12-26T12:12:03+00:00</published><media:group><media:community><media:starRating count="2" average="5.00" min="1" max="5"/><media:statistics views="7"/></media:community></media:group></entry></feed>`;

test("the public feed gives views and likes, and never claims a channel total", async () => {
  assert.deepEqual(parseFeed(FEED).map((p) => [p.id, p.title, p.views, p.likes, p.comments]), [["abc_DEF-123", "Cats & dogs", 7, 2, null]]);
  assert.throws(() => parseFeed("<html>consent</html>"), ReadProblem);
  globalThis.fetch = async () => new Response(FEED);
  const r = await readChannel("youtube", UC, null);
  assert.deepEqual([r?.totals.source, r?.totals.followers, r?.totals.posts, r?.totals.views], ["feed", null, null, 7]);
  assert.equal(await readChannel("instagram", "", null), null);
});

test("with a key every page of videos is read, and the key stays out of addresses", async () => {
  const seen: string[] = [];
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    seen.push(url);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "SECRET");
    if (url.includes("/channels?")) return Response.json({ items: [{ id: UC, statistics: { viewCount: "50", videoCount: "2", subscriberCount: "9" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
    if (url.includes("/playlistItems?")) return Response.json(url.includes("pageToken=n") ? { items: [{ contentDetails: { videoId: "b" } }] } : { items: [{ contentDetails: { videoId: "a" } }], nextPageToken: "n" });
    return Response.json({ items: ["a", "b"].map((id) => ({ id, snippet: { title: id, publishedAt: "2026-12-26T00:00:00Z" }, statistics: { viewCount: "3" } })) });
  };
  const r = await readChannel("youtube", UC, "SECRET");
  assert.equal(r?.posts.length, 2);
  assert.deepEqual([r?.totals.views, r?.totals.followers, r?.totals.likes], [50, 9, null]);
  assert.ok(seen.every((u) => !u.includes("SECRET")));
});

test("Instagram numbers that can't be read stay unknown, and a dead key says so", async () => {
  globalThis.fetch = async (u) => {
    const url = String(u);
    if (url.includes("/insights")) return Response.json({ error: { code: 100 } }, { status: 400 });
    if (url.includes("me/media")) return Response.json({ data: [{ id: "1", caption: "One\nTwo", media_product_type: "REELS", permalink: "https://www.instagram.com/reel/x/", like_count: 4, comments_count: 1 }] });
    return Response.json({ followers_count: 12, media_count: 1 });
  };
  const r = await readChannel("instagram", "", "SECRET");
  assert.deepEqual([r?.posts[0].title, r?.posts[0].kind, r?.posts[0].views, r?.totals.views, r?.totals.likes], ["One", "Reel", null, null, 4]);
  globalThis.fetch = async () => Response.json({ error: { code: 190 } }, { status: 400 });
  await assert.rejects(readChannel("instagram", "", "SECRET"), /new one/);
});

test("items that drop out of the feed still count in the total", () => {
  const r = withKnown({ posts: [post({ id: "new", views: 2 })], totals: { source: "feed", followers: null, posts: null, views: 2, likes: 0, comments: null } }, [post({ id: "old", views: 5 }), post({ id: "new", views: 1 })]);
  assert.equal(r.totals.views, 7);
  assert.equal(r.posts.length, 1);
});

test("trends leave gaps before the first reading and never mix sources", () => {
  const d = (day: string, views: number, source: "feed" | "api"): Day => ({ app: "wonderworks", platform: "youtube", day, data: { source, views, followers: null, posts: null, likes: null, comments: null } });
  const range = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
  const days = [d("2026-12-01", 5, "feed"), d("2026-12-02", 100, "api"), d("2026-12-04", 120, "api")];
  assert.deepEqual(trend(days, "wonderworks", "youtube", range, "views"), [null, 100, 100, 120]);
  assert.equal(growth([null, 100, 100, 120]), 20);
  assert.equal(growth([null, 100]), null);
});

test("the plan is measured only by what was due", () => {
  const today = "2026-12-30";
  const l = [act({ id: "1", status: "done", day: "2026-12-28" }), act({ id: "2", day: "2026-12-29" }), act({ id: "3", day: today }), act({ id: "4", day: "2027-01-02" }), act({ id: "5", kind: "lesson", status: "done", day: "2026-12-28" })];
  assert.deepEqual(kept(l, today, "2026-12-01"), { done: 1, due: 2 });
  assert.deepEqual(overdue(l, today).map((a) => a.id), ["2"]);
  const w = weekly(l, today, 4);
  assert.equal(w.length, 6);
  assert.deepEqual(w[3], { week: "2026-12-28", done: 2, planned: 3 });
});

test("best items, weekdays and an activity's own video", () => {
  const posts = [post({ id: "a", views: 3 }), post({ id: "b", views: 9 }), post({ id: "c", views: null }), post({ id: "d", views: 1 })];
  assert.deepEqual(best(posts, 2).map((p) => p.id), ["b", "a"]);
  assert.deepEqual(byWeekday(posts, "Asia/Kolkata"), [{ label: "Mon (3 posts)", value: 3 }]);
  assert.equal(postOf(act({ link: "https://www.youtube.com/watch?v=b" }), posts)?.id, "b");
  assert.equal(postOf(act({ link: "https://www.youtube.com/watch?v=someoneelse&lc=1" }), posts), undefined);
});

test("moving dates takes only what is still to go out on that channel, and never into the past", () => {
  const all = [act({ id: "a" }), act({ id: "b", status: "planned", day: "2026-12-31" }), act({ id: "c", status: "done" }), act({ id: "d", platform: "instagram" }), act({ id: "e", status: "idea", day: "" })];
  assert.deepEqual(moved(all, "wonderworks", "youtube", 1, "2026-12-29")?.map((x) => [x.a.id, x.day]), [["a", "2026-12-29"], ["b", "2027-01-01"]]);
  assert.equal(moved(all, "wonderworks", "youtube", -1, "2026-12-28"), null);
});

test("the plan is read with its version, and one that doesn't fit is counted", () => {
  const raw = (data: Record<string, unknown>) => shape({ records: [{ id: "plan", data, version: 3, updated_at: "" }], days: [], posts: [], readings: [] });
  assert.deepEqual(raw({ text: "## Who" }).plan, { text: "## Who", version: 3 });
  assert.equal(raw({}).unreadable, 1);
  assert.equal(change.safeParse({ action: "shift", app: "wonderworks", platform: "instagram", days: 0 }).success, false);
});

test("email and website work is kept without a channel, and an email still waits for approval", () => {
  const mail = act({ platform: "email", kind: "email", status: "planned" });
  assert.equal(activity.safeParse(mail).success, true);
  assert.match(heldBy(mail, defaultControls, null, [mail]).join(), /approval/);
  assert.match(heldBy({ ...mail, status: "approved", time: "23:00" }, { ...defaultControls, paused: true }, null, [mail]).join(), /paused.*Outside/);
  assert.deepEqual(heldBy({ ...mail, status: "approved" }, defaultControls, null, [mail]), []);
  const site = act({ platform: "website", kind: "page", status: "running" });
  assert.deepEqual(heldBy(site, defaultControls, null, [site]), []);
  assert.equal(activity.safeParse({ ...site, day: "" }).success, false);
  assert.equal(postOf({ ...site, link: "https://wonderapps.biz" }, [post({})]), undefined);
  assert.equal(change.safeParse({ action: "shift", app: "wonderworks", platform: "email", days: 1 }).success, false);
});

test("what needs the founder is what is overdue or must be approved within two days", () => {
  const l = [act({ id: "late", day: "2026-12-26" }), act({ id: "soon", day: "2026-12-29", status: "planned" }), act({ id: "ready", day: "2026-12-28" }), act({ id: "far", day: "2026-12-30", status: "planned" }), act({ id: "going", day: "2026-12-01", status: "running" })];
  assert.deepEqual(needsYou(l, "2026-12-27", true).map((a) => a.id), ["late", "soon"]);
  assert.deepEqual(needsYou(l, "2026-12-27", false).map((a) => a.id), ["late"]);
  const asked = [act({ id: "q", status: "idea", day: "", ask: "Yes or no?" }), act({ id: "both", status: "planned", day: "2026-12-28", ask: "Which one?" }), act({ id: "over", status: "done", ask: "Old" }), act({ id: "empty", status: "idea", day: "", ask: "" })];
  assert.deepEqual(needsYou(asked, "2026-12-27", true).map((a) => a.id), ["both", "q"]);
  assert.equal(activity.safeParse(act({ progress: { done: 3, total: 26 } })).success, true);
  assert.equal(activity.safeParse(act({ progress: { done: 27, total: 26 } })).success, false);
  assert.equal(change.safeParse({ action: "mode", app: "wonderworks", platform: "instagram", mode: "paused", version: 0 }).success, false);
  assert.equal(change.safeParse({ action: "mode", app: "wonderworks", platform: "email", mode: "paused", version: 1 }).success, false);
});

test("a series fills its days in order, and a part with its own day keeps it", () => {
  const part = (title: string, o = {}) => ({ title, link: "", ...o });
  const s = act({ id: "s", platform: "instagram", kind: "short", status: "running", day: "2026-12-27", series: { times: ["10:00", "13:00"], parts: [part("A", { link: "https://example.com/a", day: "2026-12-27", time: "16:20" }), part("B", { day: "2026-12-27", time: "" }), part("C"), part("D"), part("E")] } });
  assert.deepEqual(partsOf(s).map((p) => `${p.day} ${p.time}`), ["2026-12-27 16:20", "2026-12-27 ", "2026-12-28 10:00", "2026-12-28 13:00", "2026-12-29 10:00"]);
  assert.deepEqual(progressOf(s), { done: 1, total: 5 });
  assert.deepEqual(slots([s], "2026-12-28", true).map((x) => x.state), ["done", "late", "planned", "planned", "planned"]);
  // Two parts on the 28th use up a limit of two.
  const more = act({ id: "m", platform: "instagram", kind: "short" });
  assert.deepEqual(heldBy(more, defaultControls, { ...acc, perWeek: 20 }, [s, more]), ["Over the limit of 2 a day"]);
  assert.deepEqual(heldBy(more, defaultControls, { ...acc, perDay: 3, perWeek: 20 }, [s, more]), []);
});

test("the calendar shows dated work with its state and puts one topic on several channels together", () => {
  const l = [act({ id: "r", platform: "instagram", title: "Photos (reel)", time: "11:00" }), act({ id: "v", title: "Photos (full video)", time: "11:30" }), act({ id: "w", status: "planned", time: "09:00" }), act({ id: "o", day: "2026-12-26" }), act({ id: "i", status: "idea", day: "" }), act({ id: "x", status: "skipped" }), act({ id: "j", status: "running" })];
  const all = slots(l, "2026-12-27", true);
  assert.deepEqual(all.map((s) => [s.id, s.state]), [["o", "late"], ["w", "waiting"], ["r", "planned"], ["v", "planned"]]);
  assert.deepEqual(topics(all.filter((s) => s.day === "2026-12-28")).map((t) => [t.title, t.slots.length]), [["T", 1], ["Photos", 2]]);
});

test("a channel that builds a bank has no fixed times, limits or hours, but a pause and the approval still hold it", () => {
  const on = { ...acc, app: "wonderworks" as const, platform: "youtube" as const, perDay: 1, perWeek: 1, bank: "2026-12-27" };
  const s = act({ id: "s", kind: "short", status: "running", day: "2026-12-27", series: { times: ["10:00"], parts: [{ title: "A", link: "https://example.com/a", day: "2026-12-27", time: "22:20" }, { title: "B", link: "" }] } });
  const v = act({ id: "v", kind: "video", time: "23:00" });
  const l = [s, v, act({ id: "out", kind: "short", status: "done", day: "2026-12-27" }), act({ id: "old", kind: "short", status: "done", day: "2026-12-20" }), act({ id: "ig", platform: "instagram" }), act({ id: "c", kind: "comment", status: "done" })];
  assert.deepEqual(heldBy(v, defaultControls, on, l), []);
  assert.equal(heldBy(v, defaultControls, { ...on, bank: "" }, l).length, 3);
  assert.match(heldBy(v, { ...defaultControls, paused: true }, { ...on, mode: "paused" }, l).join(), /All marketing is paused.*YouTube is paused/);
  assert.match(heldBy({ ...v, status: "planned" }, defaultControls, on, l).join(), /approval/);
  assert.deepEqual(heldBy(act({ id: "c2", kind: "comment", time: "23:00" }), defaultControls, on, l), ["Outside 09:00 to 21:00"]);
  assert.deepEqual(banks(l, [on]), [{ app: "wonderworks", on: ["youtube"], since: "2026-12-27", done: 2, total: 4 }]);
  assert.deepEqual(banks(l, [{ ...on, bank: "" }]), []);
  assert.deepEqual(slots(l, "2026-12-27", true, [on]).map((x) => x.key), ["old", "out", "s-0", "c", "ig"]);
  assert.ok(slots(l, "2026-12-28", true, [on]).some((x) => x.key === "v"));
});

test("each marketing video is one row, built from its activities", () => {
  const en = { subject: "Jobs", lang: "en" as const }, hi = { subject: "Jobs", lang: "hi" as const };
  const parts = [{ title: "A", link: "https://example.com/a" }, { title: "B", link: "" }];
  const l = [
    act({ id: "1", platform: "instagram", kind: "short", status: "done", day: "2026-12-27", link: "https://example.com/1", video: en }),
    act({ id: "2", platform: "youtube", kind: "short", status: "approved", day: "2026-12-30", video: en }),
    act({ id: "3", platform: "youtube", kind: "video", status: "planned", day: "2026-12-30", making: true, video: en }),
    act({ id: "4", platform: "instagram", kind: "short", status: "approved", day: "", video: hi }),
    act({ id: "5", platform: "youtube", kind: "video", status: "skipped", video: hi }),
    act({ id: "6", platform: "instagram", kind: "short", status: "running", series: { times: ["10:00"], parts }, video: { subject: "Episodes", lang: "en" } }),
    act({ id: "7", platform: "youtube", kind: "short", status: "done" }),
  ];
  const rows = videoRows(l, "wonderworks");
  assert.deepEqual(rows.map((r) => r.subject), ["Episodes", "Jobs"]);
  assert.deepEqual(rows[0].cells, { "reel-en": { state: "parts", done: 1, total: 2 } });
  assert.deepEqual(Object.entries(rows[1].cells).map(([k, c]) => [k, c!.state]), [["reel-en", "live"], ["short-en", "planned"], ["full-en", "making"], ["reel-hi", "ready"]]);
  assert.deepEqual(videoTally(rows), { live: 2, planned: 2, ready: 1, making: 1 });
  assert.deepEqual(videoRows(l, "wonderark"), []);
});

test("each channel shows what is live, still to go and next", () => {
  const link = "https://example.com/v";
  const ch = (platform: "youtube" | "instagram", mode: "on" | "paused" = "on") => ({ app: "wonderworks" as const, platform, mode, url: link });
  const video = { subject: "Jobs", lang: "en" as const };
  const l = [
    act({ id: "1", kind: "short", status: "done", day: "2026-12-27", link }),
    act({ id: "2", kind: "video", time: "09:00" }),
    act({ id: "3", kind: "video", time: "19:00" }),
    act({ id: "4", kind: "short", status: "planned", day: "2027-01-05" }),
    act({ id: "5", kind: "short", status: "running", series: { times: ["20:00"], parts: [{ title: "A", link }, { title: "B", link: "" }] } }),
    ...(["comment", "post", "lesson"] as const).map((kind) => act({ id: kind, kind })),
    act({ id: "6", kind: "short", status: "idea" }), act({ id: "7", kind: "short", status: "skipped" }),
    act({ id: "8", kind: "short", platform: "instagram", day: "2026-12-30" }),
    act({ id: "9", app: "wonderark", kind: "short", status: "planned", day: "", video }),
    act({ id: "10", app: "wonderark", kind: "short", platform: "instagram", status: "planned", day: "", video }),
    act({ id: "11", app: "wonderark", kind: "video", status: "planned", day: "", video, making: true }),
  ];
  const rows = channelRows(l, [{ ...ch("youtube"), comment: { text: "Upload limit.", on: "2026-12-28", until: "2026-12-28" } }, ch("instagram", "paused")], [], "2026-12-28", "10:00");
  const by = (app: string, place: string | null) => rows.find((r) => r.app === app && r.place === place);
  assert.equal(rows.length, 3);
  assert.deepEqual(by("wonderworks", "youtube"), {
    app: "wonderworks", place: "youtube", out: 2, toGo: 4, ready: 0, next: { day: "2026-12-28", time: "19:00" }, today: 2, until: "2027-01-05",
    comments: [{ text: "Upload limit.", on: "2026-12-28" }, { text: "1 should be out by now and isn't recorded." }],
  });
  assert.deepEqual([by("wonderworks", "instagram")?.next?.day, by("wonderworks", "instagram")?.comments[0].text.slice(0, 6)], ["2026-12-30", "Paused"]);
  assert.deepEqual([by("wonderark", null)?.ready, by("wonderark", null)?.toGo, by("wonderark", null)?.next], [2, 0, null]);
  assert.match(by("wonderark", null)!.comments[0].text, /accounts to be created/);
  const old = channelRows(l, [{ ...ch("youtube"), comment: { text: "Old.", on: "2026-12-27", until: "2026-12-27" } }], [], "2026-12-28", "08:00");
  assert.deepEqual(old.find((r) => r.place === "youtube")?.comments, []);
});

test("an app's emails count its campaigns and what the portal sent", () => {
  const emails = { total: 96, sent: 8, portalFrom: "", next: "2026-12-28", time: "17:30", perDay: 10, until: "2027-01-07", replies: 1, bounces: 0, checked: "2026-12-28" };
  const l = [act({ id: "1", platform: "email", kind: "email", status: "running", emails }), act({ id: "2", platform: "email", kind: "email", emails: { ...emails, total: 10, sent: 0, portalFrom: "2026-12-30", next: "", until: "", perDay: 0 } }), act({ id: "3", platform: "email", kind: "email" })];
  const sends = [{ day: "2026-12-26", app: "wonderworks", sent: 8, unsure: 0 }, { day: "2026-12-30", app: "wonderworks", sent: 3, unsure: 1 }, { day: "2026-12-30", app: "wonderark", sent: 5, unsure: 0 }];
  const [r] = channelRows(l, [], sends, "2026-12-28", "10:00");
  assert.deepEqual([r.place, r.out, r.toGo, r.next?.time, r.until, r.mail?.perDay, r.mail?.replies, r.comments], ["email", 12, 94, "17:30", "2027-01-07", 10, 2, []]);
  assert.match(channelRows(l, [], sends, "2026-12-28", "18:00")[0].comments[0].text, /isn't recorded yet/);
  assert.match(channelRows(l, [], null, "2026-12-28", "10:00")[0].comments[0].text, /couldn't be read/);
  assert.equal(activity.safeParse({ ...l[0], id: undefined, emails: { ...emails, sent: 97 } }).success, false);
});

test("an unfinished video is held and asks nothing of the founder", () => {
  const a = act({ id: "x", status: "planned", making: true, day: "2026-12-27" });
  assert.deepEqual(heldBy(a, defaultControls, null, [a]), ["The video isn't finished yet"]);
  assert.deepEqual(needsYou([a], "2026-12-28", true), []);
  assert.equal(slots([a], "2026-12-28", true)[0].state, "making");
  const undated = act({ id: "y", status: "approved", day: "", video: { subject: "Jobs", lang: "en" } });
  assert.deepEqual(heldBy(undated, defaultControls, null, [undated]), ["It has no date yet"]);
  assert.equal(activity.safeParse({ ...undated, id: undefined }).success, true);
  assert.equal(activity.safeParse({ ...undated, id: undefined, video: undefined }).success, false);
});

test("a paused channel says how many posts wait on it", () => {
  const ch = { app: "wonderworks" as const, platform: "youtube" as const, mode: "paused" as const, bank: "" };
  const l = [act({ id: "a" }), act({ id: "b", status: "planned" }), act({ id: "d", status: "done" }), act({ id: "s", status: "running", series: { times: ["10:00"], parts: [{ title: "A", link: "" }, { title: "B", link: "https://example.com/b" }] } }), act({ id: "ig", platform: "instagram" })];
  assert.deepEqual(onHold(l, [ch]), [{ app: "wonderworks", platform: "youtube", waiting: 3 }]);
  assert.deepEqual(onHold(l, [{ ...ch, mode: "on" }]), []);
  assert.deepEqual(onHold([l[2]], [ch]), []);
});

test("a month shows whole weeks from Monday and every one of its days", () => {
  for (const [day, first, n] of [["2026-12-27", "2026-11-30", 35], ["2027-02-10", "2027-02-01", 28], ["2027-01-05", "2026-12-28", 35], ["2026-08-15", "2026-07-27", 42]] as const) {
    const d = monthDays(day);
    assert.deepEqual([d[0], d.length], [first, n], day);
    assert.ok(d.at(-1)! >= addDays(`${addDays(`${day.slice(0, 7)}-01`, 31).slice(0, 7)}-01`, -1));
  }
});

test("every answer to an email is listed, newest first, and automatic ones aren't replies", () => {
  const base = { total: 96, sent: 14, portalFrom: "", next: "", time: "", perDay: 10, until: "", replies: 0, bounces: 0, checked: "2026-12-29" };
  const said = (who: string, on: string, kind: "yes" | "no" | "auto") => ({ who, on, kind, said: "In a few words.", next: "" });
  const l = [
    act({ id: "1", platform: "email", kind: "email", emails: { ...base, answers: [said("A college", "2026-12-28", "no"), said("A charity", "2026-12-29", "yes"), said("An office", "2026-12-29", "auto")] } }),
    act({ id: "2", app: "waysofwise", platform: "email", kind: "email", emails: { ...base, answers: [said("A school", "2026-12-30", "yes")] } }),
  ];
  assert.deepEqual(answerRows(l).map((r) => r.who), ["A school", "An office", "A charity", "A college"]);
  assert.deepEqual(answerRows(l, "waysofwise").map((r) => r.who), ["A school"]);
  assert.equal(channelRows(l, [], [], "2026-12-30", "10:00").find((r) => r.app === l[0].app)?.mail?.replies, 2);
  const withWho = (who: string) => activity.safeParse({ ...l[0], emails: { ...base, answers: [said(who, "2026-12-28", "no")] } }).success;
  assert.equal(withWho("A college"), true);
  assert.equal(withWho("someone@example.com"), false);
});
