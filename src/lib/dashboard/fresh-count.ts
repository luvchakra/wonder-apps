import "server-only";
import { baseUrl } from "@/lib/careers/wonderworks";
import { readTotals } from "./db";

/**
 * Asks WonderWorks to work Skill Up's totals out now, so a press of Refresh shows them as they are at that moment
 * (owner, 2026-12-29). Only the button asks; the timed reading takes the totals as they stand. No figure is in the
 * answer: the dashboard reads them from WonderWorks' views afterwards, as always.
 *
 * The key allows this one count and nothing else. It is read over the read-only connection each time, and never stored,
 * logged, returned or put in an error: what goes wrong is told in a word or a status code.
 */

const APP = { slug: "wonderworks", envVar: "WONDERWORKS_DATABASE_URL" };
const KEY_SQL = "SELECT key FROM wonderapps_dashboard.skill_up_ask LIMIT 1";
/** WonderWorks allows itself 60 seconds. This leaves the reading that follows enough of its own time (APP_BUDGET_MS, store.ts). */
const WAIT_MS = 45_000;

/** "off": WonderWorks isn't connected here, so there is nothing to ask. */
export type FreshCount = "counted" | "failed" | "off";

export async function askForSkillUpCount({ read = readTotals, send = fetch as typeof fetch, waitMs = WAIT_MS } = {}): Promise<FreshCount> {
  const failed = (why: string): FreshCount => {
    console.warn(`[dashboard] Skill Up's fresh count: ${why}`);
    return "failed";
  };
  const signal = AbortSignal.timeout(waitMs);
  // A key changed since it was read is refused once; the second try reads it again.
  for (let again = true; ; again = false) {
    const rows = await read(APP, KEY_SQL);
    if (rows === "not_connected") return "off";
    const key = typeof rows === "string" ? null : rows[0]?.key;
    if (typeof key !== "string" || !/^[\w-]{32,128}$/.test(key)) return failed("no key to ask with");
    let res: Response;
    try {
      res = await send(`${baseUrl()}/api/skill-up/totals`, { method: "POST", headers: { authorization: `Bearer ${key}` }, redirect: "error", cache: "no-store", signal });
    } catch {
      return failed(signal.aborted ? "took too long" : "no answer");
    }
    if (res.status === 401 && again) continue;
    const body = (await res.json().catch(() => null)) as { ok?: unknown } | null;
    return res.status === 200 && body?.ok === true ? "counted" : failed(`answered ${res.status}`);
  }
}
