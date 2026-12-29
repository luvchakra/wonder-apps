import { OWN_ACCOUNTS } from "./own-accounts";
import { dashboardConfig } from "./config";
import type { AppDashboard, AppSnapshot, MetricDef, MetricResult, Window } from "./types";
import { daysIn } from "./window";

/**
 * Synthetic numbers so the dashboard can be designed, reviewed and screenshotted with no
 * database. Only ever active when DASHBOARD_DEMO=1 AND NODE_ENV is not production, so a real
 * deployment can never show invented figures.
 */
export const demoEnabled = () => process.env.DASHBOARD_DEMO === "1" && !dashboardConfig.isProd();

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 10000) / 10000;
  };
}

function one(app: AppDashboard, m: MetricDef, w: Window): MetricResult {
  const r = rng(`${app.slug}:${m.id}`);
  const base = m.kind === "stat" && m.format === "pct" ? 20 + r() * 60 : m.kind === "stat" && (m.format === "inr" || m.format === "usd") ? 5000 + r() * 90000 : 20 + r() * 600;
  switch (m.kind) {
    case "stat": {
      const v = Math.round(base * (m.snapshot ? 6 : 1) * 10) / 10;
      return { id: m.id, kind: "stat", value: m.format === "pct" ? Math.min(99, v) : v, prev: m.snapshot ? null : Math.round(v * (0.7 + r() * 0.6) * 10) / 10 };
    }
    case "series": {
      const days = daysIn(w);
      const names = m.stacked ? ["Web", "iOS", "Android"] : [undefined];
      const points = names.flatMap((name, k) => days.map((day, i) => ({ day, value: Math.round(Math.max(0, base / 10 / (k + 1) * (1 + 0.35 * Math.sin(i / 2.2 + k) + (r() - 0.5) * 0.5) + i * 0.08)), ...(name ? { series: name } : {}) })));
      return { id: m.id, kind: "series", points };
    }
    case "breakdown": {
      const labels = ["Free", "Pro", "Max", "Trial", "Other"];
      return { id: m.id, kind: "breakdown", items: labels.map((label, i) => ({ label, value: Math.round(base * (1 / (i + 1)) * (0.8 + r() * 0.4)) })) };
    }
    case "funnel": {
      let v = Math.round(base * 5);
      const labels = ["Signed up", "Finished setup", "First action", "Second action", "Back in week 2"];
      return { id: m.id, kind: "funnel", steps: labels.map((label) => ({ label, value: (v = Math.round(v * (0.55 + r() * 0.3))) })) };
    }
    case "cohort": {
      const cohorts = Array.from({ length: 8 }, (_, c) => ({
        cohort: new Date(w.end.getTime() - (8 - c) * 7 * 86_400_000).toISOString().slice(0, 10),
        size: Math.round(40 + r() * 120),
        weeks: Array.from({ length: 8 - c }, (_, k) => (k === 0 ? 100 : Math.max(4, 62 * Math.pow(0.72, k) + r() * 8))),
      }));
      return { id: m.id, kind: "cohort", cohorts };
    }
    case "table":
      return {
        id: m.id,
        kind: "table",
        rows: Array.from({ length: m.columns.length ? 12 : 3 }, (_, i) => ({ label: `Demo row ${i + 1} with a fairly long name`, note: i % 2 ? undefined : "Demo note under the row", values: m.columns.map(() => (r() < 0.15 ? null : Math.round((r() * 90) / (i + 1)))) })),
      };
  }
}

export function demoSnapshot(app: AppDashboard, w: Window): AppSnapshot {
  const results: Record<string, MetricResult> = {};
  for (const m of app.metrics) results[m.id] = one(app, m, w);
  if (app.slug === "wonderworks") Object.assign(results, look(w));
  results[OWN_ACCOUNTS] = { id: OWN_ACCOUNTS, kind: "stat", value: 0, prev: null };
  return { slug: app.slug, status: "ok", note: "Demo data", results, fetchedAt: new Date().toISOString() };
}

function look(w: Window): Record<string, MetricResult> {
  const days = daysIn(w).slice(-7);
  const st = (id: string, value: number | null, prev: number | null = null) => [id, { id, kind: "stat", value, prev } as MetricResult] as const;
  const tb = (id: string, rows: { label: string; note?: string; values: (number | null)[] }[]) => [id, { id, kind: "table", rows } as MetricResult] as const;
  return Object.fromEntries([
    st("skillup-learners", 23, w.days === 7 ? 15 : null), st("skillup-came-back", 39.1, w.days === 7 ? 33 : null), st("skillup-lessons-finished", 118, w.days === 7 ? 131 : null), st("skillup-minutes", 1460), st("skillup-tests", 31), st("skillup-certificates", 4, w.days === 7 ? 0 : null), st("skillup-on-phone", 61), st("skillup-recorded-days", 7), st("skillup-age", 15),
    tb("skillup-improve", [{ label: "Learners leave Identity and Access Management Fundamentals at lesson 3.2", note: "5 of the 8 who stopped were on “Joiner, mover and leaver processes”. Shorten it, or split it.", values: [] }, { label: "41 open courses haven't been started by anyone", note: "Excel for Analysts, Quantum Programming, SAP S/4HANA Basics and 38 more. Move the ones that matter up the list.", values: [] }]),
    tb("skillup-working", [{ label: "Learners come back", note: "9 of 23 learned on more than one day.", values: [] }]),
    ["skillup-learners-per-day", { id: "skillup-learners-per-day", kind: "series", points: days.map((day, i) => ({ day, value: [3, 5, 2, 0, 6, 8, 4][i] })) } as MetricResult],
    ["skillup-funnel", { id: "skillup-funnel", kind: "funnel", steps: [["Members", 96], ["Started a course", 34], ["Finished a lesson", 27], ["Finished a course", 6], ["Earned a certificate", 4]].map(([label, value]) => ({ label, value })) } as MetricResult],
    tb("skillup-courses", [{ label: "Identity and Access Management Fundamentals", note: "5 of the 8 who stopped left at 3.2 Joiner, mover and leaver processes. 4 took the exam. Rated 4.5 of 5 by 2.", values: [14, 3, 3] }, { label: "Prompt Engineering Basics", values: [9, 2, null] }, { label: "Quantum Computing Basics", note: "2 planned it and haven't started.", values: [4, 1, 1] }]),
    tb("skillup-unopened", Array.from({ length: 41 }, (_, i) => ({ label: `Course number ${i + 1}`, note: "Data and analysis", values: [i < 3 ? 2 : 0] }))),
    tb("skillup-topics", [{ label: "AI and automation", values: [18, 2, 9] }, { label: "Privacy and compliance", values: [7, 1, 4] }, { label: "No topic chosen", values: [0, 2, 0] }]),
    tb("skillup-wanted", [{ label: "Terraform", values: [4] }]),
    tb("skillup-by-topic", [{ label: "Cybersecurity", values: [12, 20, 5] }, { label: "Data and analysis", values: [9, 3, 0] }]),
    tb("skillup-by-kind", [{ label: "Beginner", values: [30, 22, 6] }, { label: "Intermediate", values: [10, 4, 0] }, { label: "Video", values: [32, 19, 5] }, { label: "To read", values: [12, 7, 1] }]),
  ]);
}
