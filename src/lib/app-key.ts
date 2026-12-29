/**
 * WonderWorks was called WonderJobs until 2026-12-25. This is the only file that still needs the old
 * name: rows recorded before then (copy, progress, dashboard numbers) keep the key they were saved
 * under, so that an older version of the site, brought back by a rollback, can still read them.
 */
const STORED: Record<string, string> = { wonderworks: "wonderjobs" };
const NAMED = Object.fromEntries(Object.entries(STORED).map(([now, before]) => [before, now]));

/** The key a row in the database is saved under. */
export const storedKey = (slug: string) => STORED[slug] ?? slug;
/** The app a stored key (or an old address) means. */
export const appKey = (key: string) => NAMED[key] ?? key;

/** Another app's own files still use the old name in places. Only the name as words, never code. */
export const currentName = (text: string) => text.replace(/\bWonder ?Jobs\b/g, "WonderWorks");

/** A hosting setting by its present name, or the name it had before. */
export const setting = (name: string) => process.env[name] || process.env[name.replace(/^WONDERWORKS_/, "WONDERJOBS_")];
