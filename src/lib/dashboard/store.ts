import "server-only";
import { SHOWN_FROM } from "@/lib/usage/read";
import { cache } from "react";
import { appKey, storedKey } from "@/lib/app-key";
import { restRpc } from "@/lib/content/supabase";
import { dashboardConfig } from "./config";
import { collectSnapshot } from "./db";
import { demoEnabled, demoSnapshot } from "./demo";
import { sinceLeftOut } from "./own-accounts";
import { reported } from "./registry";
import type { AppSnapshot, Window } from "./types";
import { lastCalendarMonth, lastCompleteWeek, lastDays, zonedDate } from "./window";

/**
 * The dashboard's numbers live in WonderApps' own database (private.dashboard_snapshots,
 * migration 0004), not in the products at request time. Collection runs every few hours
 * (vercel.json), when the founder presses Refresh, and when a newsletter's period has no row from
 * today; it is the only code that opens a product database. Pages and newsletters read the
 * latest stored row per product and period. Rows are finished aggregates only.
 *
 * The database functions require PROGRESS_WRITE_KEY (the same key as the progress recorder)
 * for both writing and reading, because the rows are not public.
 */

export type StoredPeriod = "7d" | "30d" | "90d" | "weekly" | "monthly";
export const STORED_PERIODS: StoredPeriod[] = ["7d", "30d", "90d", "weekly", "monthly"];

export function windowForPeriod(period: StoredPeriod, tz = dashboardConfig.timeZone(), now = new Date()): Window {
  if (period === "weekly") return lastCompleteWeek(tz, now);
  if (period === "monthly") return lastCalendarMonth(tz, now);
  return lastDays(Number.parseInt(period, 10), tz, now);
}

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";

type Row = {
  product_slug: string;
  period: StoredPeriod;
  captured_on: string;
  window_start: string;
  window_end: string;
  window_prev_start: string;
  window_tz: string;
  window_days: number;
  status: AppSnapshot["status"];
  note: string | null;
  results: AppSnapshot["results"];
  fetched_at: string;
  failed_at?: string | null;
  failed_note?: string | null;
};

export type StoredPeriodData = {
  /** One snapshot per product that has a stored row for this period. */
  snaps: Record<string, AppSnapshot>;
  /** The window the stored numbers were computed for (null when nothing is stored). */
  w: Window | null;
  /** Oldest fetch time among the products, i.e. how fresh the whole page is. */
  asOf: string | null;
  /** The day (in the dashboard time zone) the rows were collected. */
  capturedOn: string | null;
};

export type StoreState = { state: "ok" | "empty" | "no_key" | "error"; error?: string; periods: Partial<Record<StoredPeriod, StoredPeriodData>> };

const emptyPeriod = (): StoredPeriodData => ({ snaps: {}, w: null, asOf: null, capturedOn: null });

function demoState(): StoreState {
  const periods: StoreState["periods"] = {};
  for (const p of STORED_PERIODS) {
    const w = windowForPeriod(p);
    const snaps = Object.fromEntries(reported.map((a) => [a.slug, demoSnapshot(a, w)]));
    periods[p] = { snaps, w, asOf: new Date().toISOString(), capturedOn: zonedDate(new Date(), w.tz) };
  }
  return { state: "ok", periods };
}

/** Every product's latest stored row for every period. Never throws: problems come back as a state. */
export async function readStored(): Promise<StoreState> {
  if (demoEnabled()) return demoState();
  const key = writeKey();
  if (!key) return { state: "no_key", periods: {} };
  let rows: Row[];
  try {
    rows = (await restRpc<Row[]>("dashboard_snapshots_latest", { write_key: key })).map((r) => ({ ...r, product_slug: appKey(r.product_slug) }));
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 200) : "read failed";
    console.error("[dashboard] stored numbers unavailable:", error);
    return { state: "error", error, periods: {} };
  }
  const known = new Set(reported.map((a) => a.slug));
  const periods: StoreState["periods"] = {};
  for (const r of rows) {
    if (!known.has(r.product_slug) || !STORED_PERIODS.includes(r.period)) continue;
    const p = (periods[r.period] ??= emptyPeriod());
    const w: Window = { start: new Date(r.window_start), end: new Date(r.window_end), prevStart: new Date(r.window_prev_start), tz: r.window_tz, days: r.window_days };
    p.snaps[r.product_slug] = {
      slug: r.product_slug,
      status: r.status,
      note: r.note ?? undefined,
      results: r.results ?? {},
      fetchedAt: r.fetched_at,
      w,
      ...(r.failed_at ? { failed: { at: r.failed_at, note: r.failed_note ?? null } } : {}),
    };
    // All products share one window per collection; if they differ (one product failed to store
    // in a later run), the most recent one wins for the labels.
    if (!p.capturedOn || r.captured_on >= p.capturedOn) {
      p.capturedOn = r.captured_on;
      p.w = w;
    }
    if (!p.asOf || r.fetched_at < p.asOf) p.asOf = r.fetched_at;
  }
  return { state: Object.keys(periods).length ? "ok" : "empty", periods };
}

/** The same read, once per page: the layout's AI limit alert and the page itself share it. */
const readStoredOnce = cache(() => readStored());

export async function readPeriod(period: StoredPeriod): Promise<StoredPeriodData & { state: StoreState["state"]; error?: string }> {
  const s = await readStoredOnce();
  return { ...(s.periods[period] ?? emptyPeriod()), state: s.periods[period] ? "ok" : s.state === "ok" ? "empty" : s.state, error: s.error };
}

export type CollectResult = {
  ok: boolean;
  stored: number;
  /** Per product: worst status across the periods collected. */
  products: { slug: string; status: AppSnapshot["status"]; note?: string }[];
  storeError?: string;
  ms: number;
  /** What was collected, so a caller without a write key (local dev) can still use it. */
  periods: Partial<Record<StoredPeriod, StoredPeriodData>>;
};

const RANK: Record<AppSnapshot["status"], number> = { ok: 0, partial: 1, not_configured: 2, unreachable: 3 };

/** How long one product may take for all its periods. The routes that collect may run for 120 seconds. */
const APP_BUDGET_MS = 100_000;

/**
 * Collects the given periods for every product from the product databases and stores them as
 * today's rows (a later collection on the same day overwrites them). Products run in parallel,
 * each on its own small pool; periods run one after another within a product. Each product is stored
 * as soon as it has been read, and one that is too slow counts as not reached: it keeps its last
 * numbers and never costs the others theirs. A product named in `first` is read once that has finished, however it ended;
 * the wait comes out of its own time.
 */
export async function collectAndStore(periods: StoredPeriod[] = STORED_PERIODS, { collect = collectSnapshot, budgetMs = APP_BUDGET_MS, first = {} as Record<string, Promise<unknown>> } = {}): Promise<CollectResult> {
  const t0 = Date.now();
  const now = new Date();
  const tz = dashboardConfig.timeZone();
  const capturedOn = zonedDate(now, tz);
  const windows = Object.fromEntries(periods.map((p) => [p, windowForPeriod(p, tz, now)])) as Record<StoredPeriod, Window>;
  const key = writeKey();
  const refused = demoEnabled() ? "Demo mode: nothing is stored." : key ? undefined : "PROGRESS_WRITE_KEY is not set, so the numbers can't be stored.";

  const perApp = await Promise.all(
    reported.map(async (a) => {
      const out: [StoredPeriod, AppSnapshot][] = [];
      await first[a.slug]?.catch(() => {});
      for (const p of periods) {
        const snap = await inTime(collect(a, windows[p]), t0 + budgetMs - Date.now(), a.slug);
        out.push([p, snap]);
        // An unconfigured or unreachable product won't answer for the next period either.
        if (snap.status === "not_configured" || snap.status === "unreachable") {
          for (const rest of periods.slice(out.length)) out.push([rest, { ...snap }]);
          break;
        }
      }
      const ms = Date.now() - t0;
      if (ms > budgetMs / 3) console.warn(`[dashboard] ${a.slug} took ${Math.round(ms / 1000)} s to read`);
      let stored = 0;
      let storeError = refused;
      if (!refused) {
        try {
          stored = await restRpc<number>("record_dashboard_snapshot", { write_key: key, payload: { rows: out.map(([p, snap]) => toPayload(a.slug, p, capturedOn, windows[p], snap)) } });
        } catch (e) {
          storeError = e instanceof Error ? e.message.slice(0, 200) : "store failed";
        }
      }
      return { slug: a.slug, out, stored, storeError };
    }),
  );

  const collected: CollectResult["periods"] = {};
  for (const { slug, out } of perApp) {
    for (const [p, snap] of out) {
      const c = (collected[p] ??= { snaps: {}, w: windows[p], asOf: null, capturedOn });
      c.snaps[slug] = snap;
      if (!c.asOf || snap.fetchedAt < c.asOf) c.asOf = snap.fetchedAt;
    }
  }

  const products = perApp.map(({ slug, out }) => {
    const worst = out.reduce((a, [, s]) => (RANK[s.status] > RANK[a.status] ? s : a), out[0][1]);
    return { slug, status: worst.status, note: worst.note };
  });

  const stored = perApp.reduce((n, a) => n + a.stored, 0);
  const storeError = perApp.find((a) => a.storeError)?.storeError;
  if (storeError) console.error("[dashboard] collection not stored:", storeError);
  return { ok: !storeError, stored, products, storeError, ms: Date.now() - t0, periods: collected };
}

/** The product's numbers, or "not reached" once its time is up. */
async function inTime(work: Promise<AppSnapshot>, ms: number, slug: string): Promise<AppSnapshot> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<AppSnapshot>((done) => {
    timer = setTimeout(() => done({ slug, status: "unreachable", note: "Reading it took too long.", results: {}, fetchedAt: new Date().toISOString() }), Math.max(0, ms));
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

const toPayload = (slug: string, period: StoredPeriod, captured_on: string, w: Window, snap: AppSnapshot) => ({
  product_slug: storedKey(slug),
  period,
  captured_on,
  window: { start: w.start.toISOString(), end: w.end.toISOString(), prev_start: w.prevStart.toISOString(), tz: w.tz, days: w.days },
  status: snap.status,
  note: snap.note ?? null,
  results: snap.results,
  fetched_at: snap.fetchedAt,
});

/* --- history ------------------------------------------------------------- */

export type StatHistory = {
  /** Every collected day, oldest first. */
  days: string[];
  /** product → day → metric id → value. */
  values: Record<string, Record<string, Record<string, number | null>>>;
  state: StoreState["state"];
};

/**
 * Each day's stored single-number results for one period (default: the rolling 7 days, so a
 * range metric reads as "the 7 days to that day" and a point-in-time metric as "that day").
 * History builds up from the first collection; nothing is back-filled or invented.
 */
export async function readStatHistory(period: StoredPeriod = "7d", days = 180): Promise<StatHistory> {
  const tz = dashboardConfig.timeZone();
  const since = zonedDate(new Date(Date.now() - days * 86_400_000), tz);
  if (demoEnabled()) return demoHistory(period, since);
  const key = writeKey();
  if (!key) return { days: [], values: {}, state: "no_key" };
  let rows: { product_slug: string; captured_on: string; stats: Record<string, unknown> }[];
  try {
    rows = await restRpc("dashboard_stat_history", { write_key: key, p_period: period, p_since: since });
  } catch (e) {
    console.error("[dashboard] stat history unavailable:", e instanceof Error ? e.message : e);
    return { days: [], values: {}, state: "error" };
  }
  const values: StatHistory["values"] = {};
  const set = new Set<string>();
  for (const r of rows) {
    set.add(r.captured_on);
    const out: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(r.stats ?? {})) out[k] = typeof v === "number" && Number.isFinite(v) ? v : null;
    (values[appKey(r.product_slug)] ??= {})[r.captured_on] = out;
  }
  for (const slug of Object.keys(values)) values[slug] = sinceLeftOut(values[slug]);
  // The first days of this site's own count mixed in our visits (lib/usage/read.ts).
  if (values.wonderapps) values.wonderapps = Object.fromEntries(Object.entries(values.wonderapps).filter(([d]) => d >= SHOWN_FROM));
  const list = [...set].sort();
  return { days: list, values, state: list.length ? "ok" : "empty" };
}

/** One metric's values across the history's days (null where that day has no reading). */
export const historySeries = (h: StatHistory, slug: string, id: string | undefined) =>
  h.days.map((d) => (id ? (h.values[slug]?.[d]?.[id] ?? null) : null));

function demoHistory(period: StoredPeriod, since: string): StatHistory {
  const tz = dashboardConfig.timeZone();
  const shown: string[] = [];
  for (let i = 44; i >= 0; i--) {
    const d = zonedDate(new Date(Date.now() - i * 86_400_000), tz);
    if (d >= since) shown.push(d);
  }
  const values: StatHistory["values"] = {};
  for (const a of reported) {
    const base = demoSnapshot(a, windowForPeriod(period));
    values[a.slug] = Object.fromEntries(
      shown.map((d, i) => [
        d,
        Object.fromEntries(
          Object.values(base.results).flatMap((r) => (r.kind === "stat" && r.value != null ? [[r.id, Math.round(r.value * (0.6 + (0.4 * (i + 1)) / shown.length) * 10) / 10]] : [])),
        ),
      ]),
    );
  }
  return { days: shown, values, state: "ok" };
}
