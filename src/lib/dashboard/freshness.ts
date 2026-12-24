import type { AppSnapshot } from "./types";

/** Collection runs every four hours, so numbers older than this mean several runs were missed. */
export const STALE_AFTER_MS = 26 * 60 * 60_000;

/** True when the page must say the numbers are old: the newest attempt failed, or none has succeeded lately. */
export function isStale(s: Pick<AppSnapshot, "status" | "fetchedAt" | "failed">, now = Date.now()): boolean {
  if (s.status !== "ok" && s.status !== "partial") return false; // those pages show no numbers at all
  return Boolean(s.failed) || now - new Date(s.fetchedAt).getTime() > STALE_AFTER_MS;
}
