import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SkillUpFold } from "@/components/dashboard/SkillUpFold";
import { asOfLabel } from "@/components/dashboard/StoreNotice";
import { wonderworks } from "@/lib/dashboard/apps/wonderworks";
import { skillUp } from "@/lib/dashboard/apps/wonderworks-skillup";
import type { AppSnapshot, Window } from "@/lib/dashboard/types";
import { addDays, dateRange, lastDays, zonedDate } from "@/lib/dashboard/window";

/** Skill Up's totals, read from views with the names, columns and types agreed with WonderWorks. */
const TZ = "Asia/Kolkata";
const today = zonedDate(new Date(), TZ);
const app = { ...wonderworks, metrics: skillUp };
let db: { dbUrl: string; stop: () => Promise<void> };
let c: pg.Client;
let collect: (w: Window) => Promise<AppSnapshot>;

const V = "wonderapps_dashboard.skill_up_";
const VIEWS = `
  create table ${V}status (updated_at timestamptz, recorded_from date);
  create table ${V}periods (days int, span text, learners int, came_back int, opens int, lessons_finished int, minutes int, tests int, certificates int, touch_pct numeric, audio_pct numeric);
  create table ${V}days (day date, learners int, lessons_finished int, minutes int);
  create table ${V}funnel (step int, label text, members int);
  create table ${V}courses (slug text, title text, topic text, level text, format text, open boolean, lessons int, learners int, finished int, minutes int, waiting int, stopped int, stop_lesson text, stop_count int, exam_tried int, exam_passed int, certificates int, ratings int, stars numeric);
  create table ${V}findings (days int, side text, place int, text text, detail text);
  create table ${V}topics (topic text, interested int, courses int, requests int);
  create table ${V}wanted (name text, members int);`;
const TOTALS = `
  insert into ${V}status values (now() - interval '3 hours', '${addDays(today, -9)}');
  insert into ${V}periods values (7, 'now', 8, 2, 40, 20, 300, 6, 1, 62.5, 10), (7, 'before', 4, 2, 10, 5, 90, 0, 0, null, null), (30, 'now', 10, 5, 60, 30, 400, 9, 2, 50, 10);
  insert into ${V}days values ('${addDays(today, -9)}', 3, 4, 50), ('${addDays(today, -1)}', 0, 0, 0), ('${today}', 5, 6, 70);
  insert into ${V}funnel values (1, 'Members', 30), (2, 'Started a course', 12), (3, 'Finished a lesson', 9), (4, 'Finished a course', 2), (5, 'Earned a certificate', 1);
  insert into ${V}courses values
    ('a', 'Never opened', 'Data', 'Beginner', 'Video', true, 5, 0, 0, 0, 4, 0, null, null, 0, 0, 0, 0, null),
    ('b', 'Cloud basics', 'Cloud', 'Beginner', 'Video', true, 9, 11, 2, 200, 0, 8, '3.2 Networks', 5, 4, 3, 1, 2, 4.5),
    ('c', 'Hidden and unused', 'Cloud', 'Advanced', 'To read', false, 9, 0, 0, 0, 0, 0, null, null, 0, 0, 0, 0, null);
  insert into ${V}findings values (7, 'improve', 2, 'Second', ''), (7, 'improve', 1, 'Learners leave Cloud basics at lesson 3.2', '5 of the 8 who stopped were there.'), (30, 'improve', 1, 'Only for 30 days', ''), (7, 'working', 1, 'Learners come back', 'Write to someone@example.com');
  insert into ${V}topics values ('Cloud', 4, 1, 0), ('No topic chosen', 0, 0, 2);
  insert into ${V}wanted values ('Terraform', 3);`;

before(async () => {
  const { startTestDb } = (await import("../../scripts/test-db.mjs" as string)) as { startTestDb: () => Promise<typeof db> };
  db = await startTestDb();
  process.env.WONDERWORKS_DATABASE_URL = db.dbUrl;
  c = new pg.Client({ connectionString: db.dbUrl });
  await c.connect();
  await c.query("create schema if not exists wonderapps_dashboard; create view wonderapps_dashboard.left_out_check as select 'x'::text as table_name where false");
  const { collectSnapshot } = await import("@/lib/dashboard/db");
  collect = (w) => collectSnapshot(app, w);
});
after(async () => {
  await c?.end();
  await db?.stop();
});

const ids = (s: AppSnapshot) => Object.keys(s.results).filter((id) => id.startsWith("skillup-"));
const stat = (s: AppSnapshot, id: string) => {
  const r = s.results[id];
  return r?.kind === "stat" ? [r.value, r.prev] : r;
};
const rows = (s: AppSnapshot, id: string) => {
  const r = s.results[id];
  return r?.kind === "table" ? r.rows : assert.fail(JSON.stringify(r));
};
/** The day and time some hours ago, as the page writes it; the count and this may fall either side of a minute, so only the hour. */
const clock = (hours: number) => asOfLabel(new Date(Date.now() - hours * 3_600_000).toISOString(), TZ).slice(0, -3);
const week = () => lastDays(7, TZ);
const html = (snap: AppSnapshot | undefined, w = week()) => renderToStaticMarkup(createElement(SkillUpFold, { snap, w, range: "7d" }));

test("before WonderWorks shares its totals nothing fails, and the page says so", async () => {
  const s = await collect(week());
  assert.equal(s.status, "ok");
  assert.deepEqual(ids(s), []);
  for (const x of [html(s), html(undefined)]) assert.match(x, /doesn&#x27;t share Skill Up&#x27;s totals with this page yet/);
});

test("views without a row yet give no number, never a zero", async () => {
  await c.query(VIEWS);
  const s = await collect(week());
  assert.equal(s.status, "ok", JSON.stringify(Object.values(s.results).filter((r) => r.kind === "error")));
  assert.deepEqual(stat(s, "skillup-learners"), [null, null]);
  assert.match(html(s), /hasn&#x27;t worked out its first Skill Up totals yet/);
});

test("every number is read for its own period, with the time before only when it was recorded", async () => {
  await c.query(TOTALS);
  const s = await collect(week());
  assert.equal(s.status, "ok", JSON.stringify(Object.values(s.results).filter((r) => r.kind === "error")));
  assert.equal(ids(s).length, skillUp.length);
  assert.deepEqual(stat(s, "skillup-learners"), [8, 4]);
  assert.deepEqual(stat(s, "skillup-came-back"), [25, 50]);
  assert.deepEqual(stat(s, "skillup-on-phone"), [62.5, null]);
  assert.deepEqual(stat(s, "skillup-recorded-days"), [10, null]);
  const age = s.results["skillup-age"];
  assert.ok(age.kind === "stat" && Math.abs(age.value! - 3) < 0.01);
  const month = await collect(lastDays(30, TZ));
  assert.deepEqual(stat(month, "skillup-learners"), [10, null]);
  assert.deepEqual(rows(month, "skillup-improve").map((r) => r.label), ["Only for 30 days"]);
  // A newsletter's week ends before today, and WonderWorks has no totals for it.
  assert.deepEqual(stat(await collect(dateRange(addDays(today, -7), addDays(today, -1), TZ)), "skillup-learners"), [null, null]);
});

test("courses, findings and days come out in order, without an address", async () => {
  const s = await collect(week());
  assert.deepEqual(rows(s, "skillup-improve").map((r) => r.label), ["Learners leave Cloud basics at lesson 3.2", "Second"]);
  assert.deepEqual(rows(s, "skillup-working"), [{ label: "Learners come back", note: "(hidden)", values: [] }]);
  assert.deepEqual(rows(s, "skillup-courses"), [
    { label: "Cloud basics", note: "5 of the 8 who stopped left at 3.2 Networks. 4 took the exam. Rated 4.5 of 5 by 2.", values: [11, 2, 3] },
  ]);
  assert.deepEqual(rows(s, "skillup-unopened"), [{ label: "Never opened", note: "Data", values: [4] }]);
  assert.deepEqual(rows(s, "skillup-by-topic").map((r) => [r.label, ...r.values]), [["Cloud", 1, 11, 2], ["Data", 1, 0, 0]]);
  assert.deepEqual(rows(s, "skillup-by-kind").map((r) => [r.label, ...r.values]), [["Beginner", 2, 11, 2], ["Video", 2, 11, 2]]);
  assert.deepEqual(rows(s, "skillup-topics").map((r) => [r.label, ...r.values]), [["Cloud", 4, 0, 1], ["No topic chosen", 0, 2, 0]]);
  const d = s.results["skillup-learners-per-day"];
  assert.deepEqual(d.kind === "series" && d.points, [{ day: addDays(today, -1), value: 0 }, { day: today, value: 5 }]);
});

test("the page folds it, says when daily records began, and a number not known is a dash", async () => {
  const month = lastDays(30, TZ);
  const shown = html(await collect(month), month);
  const says = (page: string, words: string) => page.includes(words);
  assert.equal(says(shown, "<details open"), false);
  assert.equal(says(shown, "10 learners: usage, what to improve, what to plan"), true);
  assert.match(shown.match(/Daily records began[^<]*/)?.[0] ?? "", /began on \d+ \w+, so these six count from then, not the full 30 days/);
  assert.equal(says(shown, `Counted on ${clock(3)}`), true);
  assert.equal(says(html(await collect(week())), "Daily records began"), false);
  await c.query(`update ${V}status set updated_at = now() - interval '20 hours'; delete from ${V}periods where days = 30`);
  const old = html(await collect(month), month);
  assert.equal(says(old, `Counted on ${clock(20)}`), true);
  assert.equal(says(old, ">—<"), true);
});
