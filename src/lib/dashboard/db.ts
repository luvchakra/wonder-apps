import "server-only";
import { Pool, types } from "pg";
import { readSiteUsage } from "@/lib/usage/read";
import { setting } from "@/lib/app-key";
import { dbTls } from "./db-tls";
import { demoEnabled, demoSnapshot } from "./demo";
import { OWN_ACCOUNTS } from "./own-accounts";
import { addDays, daysIn, zonedDate } from "./window";
import type { AppDashboard, AppSnapshot, MetricDef, MetricResult, Window } from "./types";

// Keep DATE as 'YYYY-MM-DD' (the default parser makes a local-midnight Date) and bigint/numeric as numbers.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => Number(v));
types.setTypeParser(1700, (v) => Number(v));

const g = globalThis as unknown as { __waPools?: Map<string, Pool> };
const pools = (g.__waPools ??= new Map());

/** Compiling such short queries takes longer than running them, and a list of ids that doesn't fit in memory is read again for every row. */
const SETTINGS = "SET LOCAL statement_timeout = '8s'; SET LOCAL jit = off; SET LOCAL work_mem = '32MB'";
/** Made by docs/dashboard/leave-out-own-accounts.sql in each app's database. */
const OWN_ACCOUNTS_SQL = "SELECT count(*)::numeric AS value FROM wonderapps_dashboard.left_out_check";
const CONCURRENCY = 3;
/** Our own limit, just over the database's: a connection that went silent never tells us that a statement ran out of time. */
const QUERY_TIMEOUT_MS = 10_000;
/** After this many queries that ran out of time a product is left alone until the next reading, and keeps its last numbers. */
const TIMEOUTS_TO_STOP = 2;

/**
 * Belt and braces: only a single SELECT/WITH statement is ever accepted, and no write keyword
 * may appear. The real guard is the read-only transaction and the read-only database role.
 */
export function assertReadOnlySql(sql: string, where: string) {
  const s = sql.replace(/--[^\n]*/g, "").replace(/'[^']*'/g, "''").trim().replace(/;\s*$/, "");
  if (!/^(select|with)\b/i.test(s) || s.includes(";")) throw new Error(`Dashboard metric ${where} is not a single SELECT statement.`);
  if (/\b(insert\s+into|update\s+[\w".]+\s+set|delete\s+from|drop\s|alter\s|create\s|grant\s|revoke\s|truncate\s|copy\s|call\s)/i.test(s))
    throw new Error(`Dashboard metric ${where} contains a write keyword.`);
}

function poolFor(app: Pick<AppDashboard, "slug" | "envVar">): Pool | null {
  const connection = setting(app.envVar);
  if (!connection) return null;
  const existing = pools.get(app.slug);
  if (existing) return existing;
  const { url, ssl } = dbTls(connection, setting(`${app.envVar.replace(/_DATABASE_URL$/, "")}_DATABASE_CA`));
  const pool = new Pool({ connectionString: url, max: CONCURRENCY, idleTimeoutMillis: 2_000, connectionTimeoutMillis: 6_000, query_timeout: QUERY_TIMEOUT_MS, keepAlive: true, ssl, application_name: "wonderapps-dashboard" });
  pool.on("error", () => {
    /* idle client errors must not crash the function */
  });
  pools.set(app.slug, pool);
  return pool;
}

const clean = (m: string) =>
  m
    .replace(/postgres(ql)?:\/\/\S+/gi, "[connection string]")
    .replace(/\s+/g, " ")
    .slice(0, 160);

/** Labels and series names must be categories; anything that looks like an email never leaves the server. */
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const safeText = (v: unknown, max: number) => {
  const s = String(v ?? "").trim();
  return EMAIL.test(s) ? "(hidden)" : s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const safeLabel = (v: unknown) => safeText(v, 48) || "Unknown";
const TABLE_ROWS = 200;
/** SQL's NULL is "not known", which Number() would turn into 0. */
const num = (v: unknown) => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

function shape(def: MetricDef, rows: Record<string, unknown>[], w: Window): MetricResult {
  switch (def.kind) {
    case "stat":
      return { id: def.id, kind: "stat", value: num(rows[0]?.value), prev: rows[0] && "prev" in rows[0] ? num(rows[0].prev) : null };
    case "series": {
      const known = new Set(daysIn(w));
      return {
        id: def.id,
        kind: "series",
        points: rows
          .filter((r) => known.has(String(r.day)))
          .map((r) => ({ day: String(r.day), value: num(r.value) ?? 0, ...(r.series != null ? { series: safeLabel(r.series) } : {}) })),
      };
    }
    case "breakdown": {
      const all = rows.map((r) => ({ label: safeLabel(r.label), value: num(r.value) ?? 0 })).filter((r) => r.value > 0);
      all.sort((a, b) => b.value - a.value);
      const top = all.slice(0, 8);
      const rest = all.slice(8).reduce((s, r) => s + r.value, 0);
      return { id: def.id, kind: "breakdown", items: rest > 0 ? [...top, { label: "Other", value: rest }] : top };
    }
    case "funnel":
      return {
        id: def.id,
        kind: "funnel",
        steps: [...rows].sort((a, b) => Number(a.step) - Number(b.step)).map((r) => ({ label: safeLabel(r.label), value: num(r.value) ?? 0 })),
      };
    case "cohort": {
      const by = new Map<string, { size: number; weeks: (number | null)[] }>();
      for (const r of rows) {
        const c = String(r.cohort);
        const e = by.get(c) ?? { size: num(r.size) ?? 0, weeks: [] };
        e.size = num(r.size) ?? e.size;
        e.weeks[Number(r.week)] = e.size > 0 ? Math.min(100, ((num(r.active) ?? 0) / e.size) * 100) : null;
        by.set(c, e);
      }
      const cohorts = [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).slice(-8).map(([cohort, e]) => ({ cohort, size: e.size, weeks: Array.from(e.weeks, (x) => x ?? null) }));
      return { id: def.id, kind: "cohort", cohorts };
    }
    case "table":
      return {
        id: def.id,
        kind: "table",
        rows: rows.slice(0, TABLE_ROWS).map((r) => ({ label: safeText(r.label, 200) || "Unknown", ...(r.note ? { note: safeText(r.note, 300) } : {}), values: def.columns.map((c) => num(r[c.id])) })),
      };
  }
}

/** Postgres rejects extra bound parameters, so bind only as many as the query references ($1..$4). */
function paramsFor(sql: string, w: Window) {
  const max = Math.max(0, ...[...sql.matchAll(/\$(\d)/g)].map((m) => Number(m[1])));
  return [w.start, w.end, w.prevStart, w.tz].slice(0, Math.min(4, max));
}

/** undefined_table: the view a product was going to add isn't there yet. */
export const notThereYet = (def: MetricDef, e: unknown) => !!def.optional && (e as { code?: string } | null)?.code === "42P01";

/** The database's own answers carry a five-character code with a digit in it; a lost ("EPIPE") or silent connection doesn't. */
const answered = (e: unknown) => /^(?=.*\d)[0-9A-Z]{5}$/.test((e as { code?: string } | null)?.code ?? "") && !/^(08|57P)/.test((e as { code: string }).code);

/** Each app gives this login only a few connections. When two readings overlap, the later one waits its turn. */
const BUSY_WAITS_MS = [300, 600, 1000, 1500, 2000, 2500];
const busy = (e: unknown) => (e as { code?: string } | null)?.code === "53300" || /too many connections/i.test(e instanceof Error ? e.message : "");
async function connection(pool: Pool) {
  for (const wait of BUSY_WAITS_MS) {
    try {
      return await pool.connect();
    } catch (e) {
      if (!busy(e)) throw e;
      await new Promise((r) => setTimeout(r, wait * (0.75 + Math.random() / 2)));
    }
  }
  return pool.connect();
}

/**
 * One query in a read-only transaction. When the connection is lost or goes silent it is thrown away, never put back
 * for the next query, and the query is tried once more on a new one.
 */
async function readOnly(pool: Pool, sql: string, params: unknown[] = [], again = true): Promise<Record<string, unknown>[]> {
  const client = await connection(pool);
  let lost = false;
  try {
    await client.query(`BEGIN READ ONLY; ${SETTINGS}`);
    return (await client.query(sql, params)).rows;
  } catch (e) {
    lost = !answered(e);
    if (!lost || !again) throw e;
  } finally {
    if (!lost) await client.query("ROLLBACK").catch(() => (lost = true));
    client.release(lost);
  }
  return readOnly(pool, sql, params, false);
}

/** Null when an optional metric's view doesn't exist yet. */
async function runMetric(pool: Pool, def: MetricDef, w: Window, onTimeout: () => void): Promise<MetricResult | null> {
  try {
    const sql = def.sql ?? "";
    return shape(def, await readOnly(pool, sql, paramsFor(sql, w)), w);
  } catch (e) {
    if (notThereYet(def, e)) return null;
    if ((e as { code?: string } | null)?.code === "57014") onTimeout();
    return { id: def.id, kind: "error", message: clean(e instanceof Error ? e.message : "query failed") };
  }
}

/**
 * One read-only query outside the metrics: the marketing pages' members per source, and the users list. Its rows, or why there are none:
 * "not_connected", "not_recorded" (the app's view isn't there yet) or the database's reason. Never throws.
 */
export async function readTotals(app: Pick<AppDashboard, "slug" | "envVar">, sql: string, params: unknown[] = []): Promise<Record<string, unknown>[] | string> {
  assertReadOnlySql(sql, `${app.slug}/totals`);
  const pool = poolFor(app);
  if (!pool) return "not_connected";
  try {
    return await readOnly(pool, sql, params);
  } catch (e) {
    return (e as { code?: string } | null)?.code === "42P01" ? "not_recorded" : clean(e instanceof Error ? e.message : "query failed");
  }
}

/** This site's own usage, worked out from the daily totals it keeps. */
async function siteSnapshot(app: AppDashboard, w: Window): Promise<AppSnapshot> {
  const fetchedAt = new Date().toISOString();
  const write_key = process.env.PROGRESS_WRITE_KEY;
  if (!write_key) return { slug: app.slug, status: "not_configured", note: `${app.envVar} is not set.`, results: {}, fetchedAt };
  const usage = await readSiteUsage(write_key, zonedDate(w.prevStart, w.tz), addDays(zonedDate(w.end, w.tz), -1));
  const results = Object.fromEntries(app.metrics.map((m) => [m.id, shape(m, m.from?.(usage, w) ?? [], w)]));
  const since = usage.since && new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${usage.since}T00:00:00Z`));
  return { slug: app.slug, status: "ok", note: since ? `Counting began on ${since}.` : "Nothing has been counted yet.", results, fetchedAt };
}

async function snapshot(app: AppDashboard, w: Window): Promise<AppSnapshot> {
  if (demoEnabled()) return demoSnapshot(app, w);
  if (app.source === "site") return siteSnapshot(app, w);
  const fetchedAt = new Date().toISOString();
  const pool = poolFor(app);
  if (!pool) return { slug: app.slug, status: "not_configured", note: `${app.envVar} is not set.`, results: {}, fetchedAt };

  // One cheap probe first, so an unreachable database costs one timeout, not thirty.
  try {
    const client = await connection(pool);
    await client.query("SELECT 1").finally(() => client.release());
  } catch (e) {
    return { slug: app.slug, status: "unreachable", note: clean(e instanceof Error ? e.message : "could not connect"), results: {}, fetchedAt };
  }

  const results: Record<string, MetricResult> = {};
  const queue = [...app.metrics];
  let timeouts = 0;
  await Promise.all(
    Array.from({ length: app.oneAtATime ? 1 : CONCURRENCY }, async () => {
      for (let m = queue.shift(); m && timeouts < TIMEOUTS_TO_STOP; m = queue.shift()) {
        const r = await runMetric(pool, m, w, () => timeouts++);
        if (r) results[m.id] = r;
      }
    }),
  );
  if (timeouts >= TIMEOUTS_TO_STOP)
    return { slug: app.slug, status: "unreachable", note: "Its queries ran out of time, so the reading was stopped.", results: {}, fetchedAt };
  const failed = Object.values(results).filter((r) => r.kind === "error").length;
  const left = await readTotals(app, OWN_ACCOUNTS_SQL);
  // How many tables still count our own and test accounts. Nothing is stored when the app has no such list yet.
  if (typeof left !== "string") results[OWN_ACCOUNTS] = { id: OWN_ACCOUNTS, kind: "stat", value: num(left[0]?.value), prev: null };
  // It answered the probe and then nothing else: that is an unreachable product, not 36 bad metrics.
  if (failed > 0 && failed === app.metrics.length)
    return { slug: app.slug, status: "unreachable", note: "The database stopped answering while it was being read.", results: {}, fetchedAt };
  return { slug: app.slug, status: failed === 0 ? "ok" : "partial", note: failed ? `${failed} of ${app.metrics.length} metrics could not be read.` : undefined, results, fetchedAt };
}

/**
 * Computes one app's metrics for a window straight from its database. Used ONLY by collection
 * (store.ts): the daily cron, the Refresh button and a newsletter whose period has no row from
 * today. Pages never call this; they read what was stored. Never rejects.
 */
export function collectSnapshot(app: AppDashboard, w: Window): Promise<AppSnapshot> {
  return snapshot(app, w).catch(
    (e): AppSnapshot => ({ slug: app.slug, status: "unreachable", note: clean(e instanceof Error ? e.message : "unexpected error"), results: {}, fetchedAt: new Date().toISOString() }),
  );
}
