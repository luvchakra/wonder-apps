import { assertReadOnlySql } from "./db";
import type { AppDashboard } from "./types";
import { waysofwise } from "./apps/waysofwise";
import { wonderapps } from "./apps/wonderapps";
import { wonderark } from "./apps/wonderark";
import { wondercreator } from "./apps/wondercreator";
import { wonderhome } from "./apps/wonderhome";
import { wonderid } from "./apps/wonderid";
import { wonderworks } from "./apps/wonderworks";

/** Portfolio order: the same order as the public site; The Ways of the Wise, which has no deck there, comes last. */
export const apps: AppDashboard[] = [wonderhome, wonderworks, wondercreator, wonderark, wonderid, waysofwise];

/** Everything with a dashboard page: this site's own usage first, then the products. Totals across products use `apps`. */
export const reported: AppDashboard[] = [wonderapps, ...apps];

// Fail the build, not a request, if a metric is not a plain read-only SELECT or an id repeats.
for (const a of reported) {
  const seen = new Set<string>();
  for (const m of a.metrics) {
    if (seen.has(m.id)) throw new Error(`Duplicate metric id ${a.slug}/${m.id}`);
    seen.add(m.id);
    if (a.source === "site" ? !m.from : !m.sql) throw new Error(`Metric ${a.slug}/${m.id} has nothing to read.`);
    if (m.sql) assertReadOnlySql(m.sql, `${a.slug}/${m.id}`);
  }
}

export const appBySlug = (slug: string) => reported.find((a) => a.slug === slug);
