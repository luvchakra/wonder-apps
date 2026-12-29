import assert from "node:assert/strict";
import { test } from "node:test";
import { belongsTo, instant, newRow, subtitleLanguage, type Row } from "../../src/lib/marketing/youtube/list";
import { AHEAD_MS, due, fullDays, replan } from "../../src/lib/marketing/youtube/plan";

const NOW = instant("2026-12-30", "10:00")!;
const video = (name: string, more: Partial<Row> = {}): Row => ({ ...newRow("c", name, { name: `${name}.mp4`, size: 1 }), title: name, kids: "no", ai: "no", ...more });
const plan = (rows: Row[], times = ["11:00", "18:00"], now = NOW) => {
  const next = replan(rows, times, now);
  return rows.map((r) => { const t = next.get(r.key); return `${t?.day ?? r.day} ${t?.time ?? r.time}`; });
};

test("free times are given in the order of the names, around those that are taken", () => {
  assert.deepEqual(plan([video("10"), video("2"), video("3", { day: "2026-12-30", time: "18:00" }), video("4", { time: "18:00", day: "2026-12-31", videoId: "x" })]), ["2026-12-31 11:00", "2026-12-30 11:00", "2026-12-30 18:00", "2026-12-31 18:00"]);
  // Settled is settled: a second look changes nothing.
  const rows = [video("a", { day: "2026-12-30", time: "11:00", slot: true }), video("b", { day: "2026-12-30", time: "18:00", slot: true })];
  assert.equal(replan(rows, ["11:00", "18:00"], NOW).size, 0);
  // New posting times move only the videos without a time of their own.
  assert.deepEqual(plan([...rows, video("c", { day: "2027-01-01", time: "09:00" })], ["20:00"]), ["2026-12-30 20:00", "2026-12-31 20:00", "2027-01-01 09:00"]);
});

test("a day or a time alone is completed, and two of the founder's own at one time stay", () => {
  assert.deepEqual(plan([video("a", { day: "2027-01-05" }), video("b", { time: "09:30" })]), ["2027-01-05 11:00", "2026-12-31 09:30"]);
  const same = { day: "2027-01-05", time: "20:15" };
  assert.deepEqual(plan([video("a", same), video("b", { ...same, own: ["time"] }), video("c", { ...same, own: ["time"] }), video("d", same)]), ["2027-01-05 20:30", "2027-01-05 20:15", "2027-01-05 20:15", "2027-01-05 20:45"]);
});

test("one that missed its time goes out soon, also when every posting time is taken for weeks", () => {
  const busy = Array.from({ length: 60 }, (_, i) => video(`x${i}`, { day: new Date(Date.parse("2026-12-30T00:00:00Z") + Math.floor(i / 2) * 86_400_000).toISOString().slice(0, 10), time: i % 2 ? "18:00" : "11:00" }));
  assert.equal(plan([video("late", { day: "2026-12-30", time: "09:00" }), ...busy])[0], "2026-12-30 11:30");
});

test("what waits for the founder gets no time, and is never due", () => {
  const no = [video("a", { title: "" }), video("b", { kids: "" }), video("c", { problem: "x" }), video("d", { skip: true })];
  assert.equal(replan(no, ["11:00"], NOW).size, 0);
  const soon = { day: "2026-12-30", time: "11:00" };
  for (const r of no) assert.equal(due({ ...r, ...soon }, NOW), false);
  assert.equal(due(video("e", soon), NOW), true);
  assert.equal(due(video("e", soon), instant("2026-12-30", "11:00")! - AHEAD_MS - 1), false);
  assert.equal(due(video("e", soon), instant("2026-12-30", "10:50")!), false, "too close to be sure");
  assert.equal(due(video("e", { hold: true }), NOW), true);
  assert.equal(due(video("e", { now: true, day: "2027-02-01", time: "11:00" }), NOW), true);
});

test("a day with too many is named", () => {
  const day = Array.from({ length: 11 }, (_, i) => video(`x${i}`, { day: "2027-01-05", time: `${10 + i}:00` }));
  assert.deepEqual([fullDays(day), fullDays(day.slice(1))], [[{ day: "2027-01-05", count: 11 }], []]);
});

test("the names the videos have in Google Drive today", () => {
  const v = ["Ways of the Wise 01, The same argument, English (YouTube Short).mp4", "Ways of the Wise 01, The same argument, English (YouTube wide).mp4", "Ways of the Wise 01, The same argument, Hindi (YouTube wide).mp4"];
  assert.deepEqual(belongsTo("Ways of the Wise 01, The same argument, English (caption).txt", v), v.slice(0, 2));
  assert.deepEqual(belongsTo("Ways of the Wise 01, The same argument, English (wide cover).jpg", v), [v[1]]);
  assert.deepEqual(belongsTo("Ways of the Wise 01, The same argument, Hindi.srt", v), [v[2]]);
  assert.equal(subtitleLanguage("Ways of the Wise 01, The same argument, Hindi.srt"), "hi");
  const p = ["01-same-argument-en-youtube-short.mp4", "01-same-argument-en-youtube-wide.mp4", "02-one-becomes-ten-en-youtube-wide.mp4"];
  assert.deepEqual(belongsTo("01-same-argument-en-youtube-description.txt", p), p.slice(0, 2));
  assert.deepEqual(belongsTo("01-same-argument-en-youtube-wide-cover.jpg", p), [p[1]]);
  assert.deepEqual(belongsTo("1.txt", ["10 a.mp4", "1 a.mp4"]), ["1 a.mp4"]);
});
