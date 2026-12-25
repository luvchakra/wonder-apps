import type { AppSnapshot } from "./types";
import { zonedDate } from "./window";

/** A product that has used up its monthly AI limit. */
export type AiLimitAlert = { slug: string; spent: number | null; limit: number | null; asOf: string };

const value = (s: AppSnapshot, id: string) => {
  const r = s.results[id];
  return r?.kind === "stat" ? r.value : null;
};

/**
 * The products whose latest stored numbers say the monthly AI limit is reached. Numbers read in an
 * earlier month say nothing about this one, so they raise no alert.
 */
export function aiLimitAlerts(snaps: Record<string, AppSnapshot>, tz: string, now = new Date()): AiLimitAlert[] {
  const month = zonedDate(now, tz).slice(0, 7);
  return Object.values(snaps).flatMap((s) => {
    const used = value(s, "ai-month-used");
    if (used == null || used < 100 || zonedDate(new Date(s.fetchedAt), tz).slice(0, 7) !== month) return [];
    return [{ slug: s.slug, spent: value(s, "ai-month-spent"), limit: value(s, "ai-month-limit"), asOf: s.fetchedAt }];
  });
}
