import type { AppSnapshot } from "./types";

/**
 * Our own and test accounts must never be in a number. Each app leaves them out inside its own database
 * (docs/dashboard/leave-out-own-accounts.sql); the stored row says how many of its tables don't do so yet.
 */
export const OWN_ACCOUNTS = "own-accounts-counted";

export const OWN_ACCOUNTS_NOTE = "Includes test accounts";

/** True while an app's numbers may still include them. This site's own totals have no accounts. */
export function countsOwnAccounts(snap: AppSnapshot | undefined | null): boolean {
  if (!snap || snap.slug === "wonderapps" || (snap.status !== "ok" && snap.status !== "partial")) return false;
  const r = snap.results[OWN_ACCOUNTS];
  return !(r?.kind === "stat" && r.value === 0);
}

type Days = Record<string, Record<string, number | null>>;

/** Once an app leaves them out, its earlier days are no longer shown: they were counted with those accounts in them. */
export function sinceLeftOut(days: Days): Days {
  const all = Object.keys(days).sort();
  let from = all.length;
  while (from > 0 && days[all[from - 1]][OWN_ACCOUNTS] === 0) from--;
  return from === all.length ? days : Object.fromEntries(all.slice(from).map((d) => [d, days[d]]));
}
