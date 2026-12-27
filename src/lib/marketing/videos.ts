import { progressOf } from "./calendar";
import type { Activity, AppId } from "./schema";

type Item = Activity & { id: string };
export const LANGS = { en: "English", hi: "Hindi" } as const;
/** The three places a marketing video goes: the upright one on Instagram and as a Short, the wide one as a normal YouTube video. */
export const OUTLETS = { reel: "Instagram", short: "Short", full: "Full size" } as const;
export type Lang = keyof typeof LANGS;
export type Outlet = keyof typeof OUTLETS;
/** live: it is out; planned: it has a date; ready: finished, no date; making: not finished yet; parts: many episodes in one job. */
export type Cell = { state: "live" | "planned" | "ready" | "making"; day: string; link: string } | { state: "parts"; done: number; total: number };
export type VideoRow = { subject: string; cells: Partial<Record<`${Outlet}-${Lang}`, Cell>> };

const outletOf = (a: Activity): Outlet | null => (a.kind === "short" ? (a.platform === "instagram" ? "reel" : a.platform === "youtube" ? "short" : null) : a.kind === "video" && a.platform === "youtube" ? "full" : null);

function cellOf(a: Item): Cell | null {
  if (a.status === "skipped" || a.status === "idea") return null;
  if (a.status === "running") { const p = progressOf(a); return p ? { state: "parts", ...p } : null; }
  return { state: a.status === "done" ? "live" : a.making ? "making" : a.day ? "planned" : "ready", day: a.day, link: a.link };
}

/** One row per marketing video of an app, the next to go out first and the finished ones last. Built from the activities, so there is nothing else to keep up to date. */
export function videoRows(list: Item[], app: AppId): VideoRow[] {
  const rows = new Map<string, VideoRow>();
  for (const a of list) {
    const outlet = a.app === app && a.video ? outletOf(a) : null;
    const cell = outlet && cellOf(a);
    if (!cell) continue;
    const row = rows.get(a.video!.subject) ?? { subject: a.video!.subject, cells: {} };
    row.cells[`${outlet!}-${a.video!.lang}`] = cell;
    rows.set(row.subject, row);
  }
  const next = (r: VideoRow) => Object.values(r.cells).flatMap((c) => (c.state === "parts" ? [""] : c.state === "live" ? [] : [c.day || "9998"])).sort()[0] ?? "9999";
  return [...rows.values()].sort((a, b) => next(a).localeCompare(next(b)) || a.subject.localeCompare(b.subject, "en", { numeric: true }));
}

/** How many uploads are out, dated, ready without a date, and still being made. Episodes count one by one; those not out have a date. */
export function videoTally(rows: VideoRow[]) {
  const t = { live: 0, planned: 0, ready: 0, making: 0 };
  for (const c of rows.flatMap((r) => Object.values(r.cells))) {
    if (c.state === "parts") { t.live += c.done; t.planned += c.total - c.done; } else t[c.state]++;
  }
  return t;
}
