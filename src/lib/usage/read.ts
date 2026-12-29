import "server-only";
import { restRpc } from "@/lib/content/supabase";
import type { SiteUsage } from "@/lib/dashboard/types";

/**
 * The first day the dashboard shows. The totals of 27 and 28 December 2026 stay stored but mix in our own visits and
 * programs that only opened links, and a daily total can't be taken apart afterwards.
 */
export const SHOWN_FROM = "2026-12-29";

/** This site's daily totals for the dashboard. Days before the first one shown are unknown, never zero. */
export async function readSiteUsage(write_key: string, from: string, to: string): Promise<SiteUsage> {
  const u = await restRpc<SiteUsage>("site_usage", { write_key, p_from: from, p_to: to });
  return { since: u.since && u.since < SHOWN_FROM ? SHOWN_FROM : u.since, rows: u.rows.filter((r) => r.day >= SHOWN_FROM) };
}
