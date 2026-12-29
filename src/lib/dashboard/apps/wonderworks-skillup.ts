import type { MetricDef, TableDef } from "../types";

/**
 * How WonderWorks' members use Skill Up, its courses. Every view here is WonderWorks' own: finished totals that its server
 * works out with the same code as its admin page Courses → Analytics, so both agree. Never who, never what anyone typed.
 * Our own, test and admin accounts are left out there. All optional: until WonderWorks shares a view, its numbers are left out.
 */

/** The totals are for 7, 30 and 90 days ending today. Any other window (the newsletters') has none, so it gets no number. */
const PERIOD = `p AS (SELECT $1::timestamptz AS w_start, $2::timestamptz AS w_end),
d AS (SELECT round(extract(epoch FROM p.w_end - p.w_start) / 86400)::int AS days FROM p WHERE p.w_end > now())`;

/** One of the period's totals, and the same for the time before; null when that time wasn't fully recorded. */
const total = (expr: string) => `WITH ${PERIOD}
SELECT max(${expr}) FILTER (WHERE s.span = 'now')::numeric AS value, max(${expr}) FILTER (WHERE s.span = 'before')::numeric AS prev
FROM wonderapps_dashboard.skill_up_periods s JOIN d ON d.days = s.days`;

const findings = (side: "working" | "improve") => `WITH ${PERIOD}
SELECT f.text AS label, f.detail AS note
FROM wonderapps_dashboard.skill_up_findings f JOIN d ON d.days = f.days
WHERE f.side = '${side}' ORDER BY f.place`;

const STARTED: TableDef["columns"] = [
  { id: "learners", label: "Started", format: "int" },
  { id: "finished", label: "Finished", format: "int" },
];

const base = { section: "learning", optional: true } as const;

export const skillUp: MetricDef[] = [
  { ...base, kind: "stat", id: "skillup-learners", label: "Learners", format: "int", hint: "Members who opened a lesson in the period.", sql: total("s.learners") },
  { ...base, kind: "stat", id: "skillup-came-back", label: "Came back another day", format: "pct", hint: "Share of the period's learners who learned on more than one day.", sql: total("round(100.0 * s.came_back / NULLIF(s.learners, 0), 1)") },
  { ...base, kind: "stat", id: "skillup-lessons-finished", label: "Lessons finished", format: "int", hint: "Lessons finished in the period, by everyone together.", sql: total("s.lessons_finished") },
  { ...base, kind: "stat", id: "skillup-minutes", label: "Minutes of learning", format: "int", hint: "Time spent in lessons in the period, by everyone together.", sql: total("s.minutes") },
  { ...base, kind: "stat", id: "skillup-tests", label: "Tests handed in", format: "int", hint: "Quizzes, assessments and exams handed in during the period.", sql: total("s.tests") },
  { ...base, kind: "stat", id: "skillup-certificates", label: "Certificates", format: "int", hint: "Certificates earned in the period.", sql: total("s.certificates") },
  { ...base, kind: "stat", id: "skillup-on-phone", label: "Learning time on a phone or tablet", format: "pct", good: "neutral", hint: "Share of the period's learning time spent on a phone or tablet.", sql: total("s.touch_pct") },
  {
    ...base, kind: "stat", id: "skillup-recorded-days", label: "Days of daily records", format: "int", snapshot: true, good: "neutral",
    hint: "How many days of daily activity have been kept, up to and including today. Nothing daily exists from before that.",
    sql: `SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date - s.recorded_from + 1)::numeric AS value FROM wonderapps_dashboard.skill_up_status s LIMIT 1`,
  },
  {
    ...base, kind: "stat", id: "skillup-age", label: "Age of these totals", format: "hours", snapshot: true, good: "neutral",
    hint: "How long before this reading WonderWorks last worked them out. It does so every four hours, and when you press Refresh.",
    sql: `SELECT round(GREATEST(0, extract(epoch FROM now() - s.updated_at)) / 3600.0, 4)::numeric AS value FROM wonderapps_dashboard.skill_up_status s LIMIT 1`,
  },
  {
    ...base, kind: "table", id: "skillup-improve", label: "What to improve", columns: [], empty: "Nothing to fix from what is recorded so far.",
    hint: "Worked out by WonderWorks. A course needs 5 learners before it is judged.", sql: findings("improve"),
  },
  {
    ...base, kind: "table", id: "skillup-working", label: "What is working", columns: [], empty: "Nothing stands out yet. A course needs 5 learners before it is judged.",
    sql: findings("working"),
  },
  {
    ...base, kind: "series", id: "skillup-learners-per-day", label: "Learners per day", format: "int", style: "bars", fromFirstPoint: true,
    hint: "Members who opened a lesson that day.",
    sql: `WITH p AS (SELECT $1::timestamptz AS w_start, $2::timestamptz AS w_end)
SELECT s.day, s.learners::numeric AS value FROM wonderapps_dashboard.skill_up_days s, p
WHERE s.day >= (p.w_start AT TIME ZONE 'Asia/Kolkata')::date AND s.day < (p.w_end AT TIME ZONE 'Asia/Kolkata')::date ORDER BY 1`,
  },
  {
    ...base, kind: "funnel", id: "skillup-funnel", label: "From member to certificate, all time", hint: "Everything members have done, also before daily records began.",
    sql: `SELECT s.step, s.label, s.members::numeric AS value FROM wonderapps_dashboard.skill_up_funnel s ORDER BY 1`,
  },
  {
    ...base, kind: "table", id: "skillup-courses", label: "Courses members have started, all time", empty: "Nobody has started a course yet.",
    hint: "Most used first.",
    columns: [...STARTED, { id: "exam_passed", label: "Passed exam", format: "int" }],
    sql: `SELECT c.title AS label, c.learners::numeric AS learners, c.finished::numeric AS finished, CASE WHEN c.exam_tried > 0 THEN c.exam_passed END::numeric AS exam_passed,
       concat_ws(' ', CASE WHEN NOT c.open THEN 'Closed to members.' END,
         CASE WHEN c.stop_lesson IS NOT NULL THEN format('%s of the %s who stopped left at %s.', c.stop_count, c.stopped, c.stop_lesson) END,
         CASE WHEN c.exam_tried > 0 THEN format('%s took the exam.', c.exam_tried) END,
         CASE WHEN c.ratings > 0 THEN format('Rated %s of 5 by %s.', c.stars, c.ratings) END,
         CASE WHEN c.waiting > 0 THEN format('%s planned it and haven''t started.', c.waiting) END) AS note
FROM wonderapps_dashboard.skill_up_courses c WHERE c.learners > 0
ORDER BY c.learners DESC, c.finished DESC, c.title LIMIT 200`,
  },
  {
    ...base, kind: "table", id: "skillup-unopened", label: "Open courses nobody has started", empty: "Every open course has been started.",
    hint: "“Planned” is how many members have it on their learning path.",
    columns: [{ id: "waiting", label: "Planned", format: "int" }],
    sql: `SELECT c.title AS label, c.topic AS note, c.waiting::numeric AS waiting
FROM wonderapps_dashboard.skill_up_courses c WHERE c.open AND c.learners = 0 ORDER BY c.waiting DESC, c.title LIMIT 200`,
  },
  {
    ...base, kind: "table", id: "skillup-by-topic", label: "Courses by topic, all time", empty: "No course is open yet.",
    hint: "Someone who started two courses in a topic counts twice.",
    columns: [{ id: "courses", label: "Courses", format: "int" }, ...STARTED],
    sql: `SELECT c.topic AS label, count(*)::numeric AS courses, sum(c.learners)::numeric AS learners, sum(c.finished)::numeric AS finished
FROM wonderapps_dashboard.skill_up_courses c WHERE c.open OR c.learners > 0 GROUP BY 1 ORDER BY 3 DESC, 2 DESC, 1 LIMIT 40`,
  },
  {
    ...base, kind: "table", id: "skillup-by-kind", label: "Courses by level and format, all time", empty: "No course is open yet.",
    hint: "Someone who started two such courses counts twice.",
    columns: [{ id: "courses", label: "Courses", format: "int" }, ...STARTED],
    sql: `SELECT k.label, count(*)::numeric AS courses, sum(c.learners)::numeric AS learners, sum(c.finished)::numeric AS finished
FROM wonderapps_dashboard.skill_up_courses c CROSS JOIN LATERAL (VALUES (1, c.level), (2, c.format)) AS k(part, label)
WHERE c.open OR c.learners > 0 GROUP BY k.part, k.label ORDER BY k.part, 3 DESC, 1`,
  },
  {
    ...base, kind: "table", id: "skillup-topics", label: "Topics members want", empty: "Nobody has chosen a topic or asked for a course yet.",
    hint: "Members who chose the topic as an interest, the open courses in it, and course requests not answered yet.",
    columns: [{ id: "interested", label: "Interested", format: "int" }, { id: "requests", label: "Requests", format: "int" }, { id: "courses", label: "Courses", format: "int" }],
    sql: `SELECT t.topic AS label, t.interested::numeric AS interested, t.requests::numeric AS requests, t.courses::numeric AS courses
FROM wonderapps_dashboard.skill_up_topics t ORDER BY t.interested + t.requests DESC, t.courses, 1 LIMIT 40`,
  },
  {
    ...base, kind: "table", id: "skillup-wanted", label: "Skills members saved that no course teaches", empty: "No skill has been saved by 3 or more members yet.",
    hint: "Only skills saved by 3 members or more.",
    columns: [{ id: "members", label: "Members", format: "int" }],
    sql: `SELECT s.name AS label, s.members::numeric AS members FROM wonderapps_dashboard.skill_up_wanted s ORDER BY 2 DESC, 1 LIMIT 15`,
  },
];
