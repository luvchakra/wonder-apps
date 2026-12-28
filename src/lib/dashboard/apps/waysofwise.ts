import type { AppDashboard, MetricDef } from "../types";

/*
 * The Ways of the Wise founder metrics.
 *
 * Children use this product, so its database shows the dashboard's role finished totals only: views in the schema
 * `wonderapps_dashboard`, which that project owns and which start from accounts that aren't ours. No table, account or
 * child can be read. An account is a family's sign-in.
 *
 *   daily_totals(day, metric, series, value)   no row means none that day
 *   active_accounts(day, d1, d7, d30)          distinct accounts that played an episode; null before recording began
 *   totals_now(metric, label, value)           as it stands
 *   weekly_retention(cohort, week, active, size)
 *   signup_steps(day, step, label, value)      by sign-up day
 *
 * The views' days are India's (Asia/Kolkata), the dashboard's default time zone.
 */

/** Plays have been recorded from this day; a period that starts earlier has nothing to be compared with. */
const PLAYS_SINCE = "2026-12-14";

const q = (select: string) => `WITH p AS (
  SELECT ($1::timestamptz AT TIME ZONE $4::text)::date AS s, ($2::timestamptz AT TIME ZONE $4::text)::date AS e,
         ($3::timestamptz AT TIME ZONE $4::text)::date AS ps
)
${select}`;

/** A daily total added up over the window and the one before it. */
const sum = (metric: string, since?: string) =>
  q(`SELECT ${since ? `CASE WHEN p.e > date '${since}' THEN ` : ""}coalesce(sum(t.value) FILTER (WHERE t.day >= p.s), 0)${since ? " END" : ""}::numeric AS value,
       ${since ? `CASE WHEN p.ps >= date '${since}' THEN ` : ""}coalesce(sum(t.value) FILTER (WHERE t.day < p.s), 0)${since ? " END" : ""}::numeric AS prev
FROM p LEFT JOIN wonderapps_dashboard.daily_totals t ON t.metric = '${metric}' AND t.day >= p.ps AND t.day < p.e
GROUP BY p.s, p.e, p.ps`);

const daily = (metric: string, series = false) =>
  q(`SELECT t.day, sum(t.value)::numeric AS value${series ? ", initcap(t.series) AS series" : ""}
FROM wonderapps_dashboard.daily_totals t, p
WHERE t.metric = '${metric}' AND t.day >= p.s AND t.day < p.e
GROUP BY ${series ? "1, 3 ORDER BY 1, 3" : "1 ORDER BY 1"}`);

/** Active accounts on the window's last day (today at the latest), and one window earlier. */
const active = (expr: (a: string) => string) =>
  q(`SELECT ${expr("n")}::numeric AS value, ${expr("b")}::numeric AS prev
FROM p CROSS JOIN LATERAL (SELECT least(p.e - 1, max(x.day)) AS day FROM wonderapps_dashboard.active_accounts x) l
LEFT JOIN wonderapps_dashboard.active_accounts n ON n.day = l.day
LEFT JOIN wonderapps_dashboard.active_accounts b ON b.day = l.day - (p.e - p.s)`);

const now = (metric: string) => `SELECT sum(value)::numeric AS value FROM wonderapps_dashboard.totals_now WHERE metric = '${metric}'`;
const nowBy = (metric: string) => `SELECT initcap(label) AS label, sum(value)::numeric AS value
FROM wonderapps_dashboard.totals_now WHERE metric = '${metric}' GROUP BY 1 ORDER BY 2 DESC, 1`;

const metrics: MetricDef[] = [
  /* ------------------------------------------------------------------ audience */
  {
    kind: "stat", id: "total-accounts", section: "audience", label: "Accounts", format: "int", snapshot: true, headline: true,
    hint: "Families with an account today. One account can have several children watching.",
    sql: now("accounts"),
  },
  {
    kind: "stat", id: "new-accounts", section: "audience", label: "New accounts", format: "int", headline: true,
    hint: "Accounts confirmed in the window.",
    sql: sum("signups"),
  },
  {
    kind: "stat", id: "dau", section: "audience", label: "Daily active accounts", format: "int", snapshot: true,
    hint: "Accounts that played an episode on the window's last day. Recorded since 13 December 2026.",
    sql: active((a) => `${a}.d1`),
  },
  {
    kind: "stat", id: "wau", section: "audience", label: "Weekly active accounts", format: "int", snapshot: true, headline: true,
    hint: "Accounts that played an episode in the 7 days to the window's last day. Recorded since 13 December 2026.",
    sql: active((a) => `${a}.d7`),
  },
  {
    kind: "stat", id: "mau", section: "audience", label: "Monthly active accounts", format: "int", snapshot: true, headline: true,
    hint: "Accounts that played an episode in the 30 days to the window's last day. Recorded since 13 December 2026, so it covers fewer days until 11 January 2027.",
    sql: active((a) => `${a}.d30`),
  },
  {
    kind: "stat", id: "stickiness", section: "audience", label: "Stickiness (DAU / MAU)", format: "pct", snapshot: true,
    hint: "Daily actives as a share of monthly actives. Higher means more families come back often.",
    sql: active((a) => `round(100.0 * ${a}.d1 / nullif(${a}.d30, 0), 1)`),
  },
  {
    kind: "stat", id: "came-back", section: "audience", label: "New accounts that came back", format: "pct",
    hint: "Of the accounts made in the window, how many played an episode on a later day too. Recent ones have had less time.",
    sql: q(`SELECT round(100.0 * sum(t.value) FILTER (WHERE t.step = 4 AND t.day >= p.s) / nullif(sum(t.value) FILTER (WHERE t.step = 1 AND t.day >= p.s), 0), 1)::numeric AS value
FROM wonderapps_dashboard.signup_steps t, p
WHERE t.day >= p.s AND t.day < p.e`),
  },
  { kind: "series", id: "signups-per-day", section: "audience", label: "Sign-ups per day", format: "int", style: "bars", sql: daily("signups") },
  {
    kind: "funnel", id: "activation-funnel", section: "audience", label: "First steps of new accounts",
    hint: "Accounts made in the window, then how many ever started an episode and finished one.",
    sql: q(`SELECT t.step, t.label, sum(t.value)::numeric AS value
FROM wonderapps_dashboard.signup_steps t, p
WHERE t.step <= 3 AND t.day >= p.s AND t.day < p.e
GROUP BY 1, 2 ORDER BY 1`),
  },
  {
    kind: "cohort", id: "weekly-retention", section: "audience", label: "Weekly retention by sign-up week",
    hint: "Accounts made in a week, and how many played an episode in each following week. The current week is partial; the week of 7 December 2026 is left out because recording began in it.",
    sql: `SELECT cohort, week, active, size FROM wonderapps_dashboard.weekly_retention ORDER BY 1, 2`,
  },

  /* ---------------------------------------------------------------- engagement */
  {
    kind: "stat", id: "plays", section: "engagement", label: "Episode plays", format: "int", headline: true,
    hint: "Every time an episode was played, repeats included. Recorded since 14 December 2026; no comparison with a period before that.",
    sql: sum("plays", PLAYS_SINCE),
  },
  {
    kind: "stat", id: "episodes-started", section: "engagement", label: "Episodes started", format: "int", headline: true,
    hint: "Episodes an account opened for the first time in the window.",
    sql: sum("episodes_started"),
  },
  { kind: "series", id: "plays-per-day", section: "engagement", label: "Episode plays per day", format: "int", style: "bars", fromFirstPoint: true, hint: "Recorded since 14 December 2026.", sql: daily("plays") },
  {
    kind: "series", id: "started-per-day", section: "engagement", label: "Episodes started per day, by series", format: "int", stacked: true, style: "bars",
    hint: "First time an account opens an episode.",
    sql: daily("episodes_started", true),
  },
  {
    kind: "stat", id: "plays-hindi", section: "engagement", label: "Plays in Hindi", format: "int",
    hint: "Plays in a language other than English. Recorded since 14 December 2026.",
    sql: sum("plays_hindi", PLAYS_SINCE),
  },
  {
    kind: "stat", id: "plays-audio", section: "engagement", label: "Listened to as audio", format: "int",
    hint: "Plays with sound only. Recorded since 14 December 2026.",
    sql: sum("plays_audio", PLAYS_SINCE),
  },

  /* ------------------------------------------------------------------- product */
  {
    kind: "stat", id: "episodes-finished", section: "product", label: "Episodes finished", format: "int", snapshot: true,
    hint: "All time: each episode once per account.",
    sql: now("episodes_finished"),
  },
  {
    kind: "stat", id: "watch-minutes", section: "product", label: "Minutes watched", format: "int", snapshot: true,
    hint: "All time, an estimate from how far each episode was watched.",
    sql: now("watch_minutes"),
  },
  { kind: "breakdown", id: "started-by-series", section: "product", label: "Episodes started by series", format: "int", hint: "All time: each episode once per account.", sql: nowBy("episodes_started") },
  { kind: "breakdown", id: "minutes-by-series", section: "product", label: "Minutes watched by series", format: "int", hint: "All time, an estimate.", sql: nowBy("watch_minutes") },
  { kind: "stat", id: "shared-links-opened", section: "product", label: "Shared links opened", format: "int", hint: "Times someone opened an episode link that was shared, in the window.", sql: sum("shared_links_opened") },

  /* ------------------------------------------------------------------- revenue */
  { kind: "breakdown", id: "plan-mix", section: "revenue", label: "Accounts by plan", format: "int", hint: "Accounts today. Payments aren't switched on, so there is no revenue to show.", sql: nowBy("plan") },

  /* -------------------------------------------------------------------- health */
  { kind: "stat", id: "open-feedback", section: "health", label: "Feedback waiting for an answer", format: "int", snapshot: true, good: "down", sql: now("open_feedback") },
  { kind: "stat", id: "site-errors", section: "health", label: "Site errors, last 7 days", format: "int", snapshot: true, good: "down", hint: "Errors the site recorded in the last 7 days, whatever period is chosen.", sql: now("site_errors_7d") },
  { kind: "stat", id: "feedback-received", section: "health", label: "Feedback received", format: "int", good: "neutral", sql: sum("feedback") },
];

export const waysofwise: AppDashboard = {
  slug: "waysofwise",
  envVar: "WAYSOFWISE_DATABASE_URL",
  focus: "Do families who sign up start an episode, and come back for another?",
  activeDefinition: "An account is active on a day if at least one episode was watched or listened to that day. Signing in alone doesn't count.",
  metrics,
};
