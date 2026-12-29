import "server-only";
import { dashboardConfig } from "./config";
import { readTotals } from "./db";
import { demoEnabled } from "./demo";
import { apps } from "./registry";
import { inOrder, LAST_PAGE_ALL, PAGE_SIZE, toUser, type AppUsers, type Show, type Sort, type User, type UsersPage, type UsersRequest } from "./users-list";
import { RANGES, type RangeKey } from "./types";
import { lastDays } from "./window";

/**
 * Read from each app at the moment the page asks, and never stored, logged or emailed: these are people.
 * The view belongs to the app, which leaves out our own and test accounts in it.
 */
const ORDER: Record<Sort, string> = {
  joined: "date_trunc('milliseconds', joined_at) DESC NULLS LAST",
  seen: "date_trunc('milliseconds', last_seen_at) DESC NULLS LAST",
  name: `lower(coalesce(nullif(btrim(name), ''), nullif(btrim(email), ''), '')) COLLATE "C"`,
};
export const usersSql = (sort: Sort) => `
WITH u AS MATERIALIZED (
  SELECT id, name, email, joined_at, last_seen_at, sign_in_method, source, plan, status, details
  FROM wonderapps_dashboard.users_list
  WHERE position(lower($1::text) IN lower(concat_ws(' ', name, email, id, source, plan, status, details::text))) > 0
    AND ($4::timestamptz IS NULL OR joined_at >= $4::timestamptz)
    AND ($5::timestamptz IS NULL OR last_seen_at >= $5::timestamptz)
), p AS (
  SELECT row_number() OVER (ORDER BY ${ORDER[sort]}, id COLLATE "C") AS n, u.* FROM u
)
SELECT (SELECT count(*) FROM u) AS total,
  (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY n), '[]'::jsonb) FROM p WHERE n > $2::int AND n <= $2::int + $3::int) AS rows`;

const PROBLEMS: Record<string, string> = { not_connected: "Not connected", not_recorded: "Doesn't share its users yet" };

/** The same days as the Overview's: whole days in India, today included. */
const sinceFor = (show: Show, range: RangeKey) => {
  const start = (days: number) => lastDays(days, dashboardConfig.timeZone()).start.toISOString();
  return { joined: show === "new" ? start(RANGES[range].days) : null, seen: show === "active" ? start(30) : show === "week" ? start(7) : null };
};

export async function readUsers({ app, sort, page, q, show = "all", range = "30d" }: Omit<UsersRequest, "show" | "range"> & Partial<Pick<UsersRequest, "show" | "range">>): Promise<UsersPage> {
  const since = sinceFor(show, range);
  if (demoEnabled()) return demoUsers({ app, sort, page, q }, since);
  const chosen = app ? apps.filter((a) => a.slug === app) : apps;
  const at = app ? page : Math.min(page, LAST_PAGE_ALL);
  const skip = (at - 1) * PAGE_SIZE;
  const users: User[] = [];
  const read = await Promise.all(
    chosen.map(async (a): Promise<AppUsers> => {
      // Together, the page can hold anyone up to its last place in any one app.
      const r = await readTotals(a, usersSql(sort), [q, app ? skip : 0, app ? PAGE_SIZE : skip + PAGE_SIZE, since.joined, since.seen]);
      if (typeof r === "string") return { app: a.slug, total: null, problem: PROBLEMS[r] ?? `Couldn't be read: ${r}` };
      users.push(...((r[0]?.rows ?? []) as Record<string, unknown>[]).map((x) => toUser(a.slug, x)));
      return { app: a.slug, total: Number(r[0]?.total ?? 0) };
    }),
  );
  const sorted = inOrder(users, sort);
  return { users: app ? sorted : sorted.slice(skip, skip + PAGE_SIZE), total: read.reduce((s, a) => s + (a.total ?? 0), 0), apps: read };
}

/** Made-up people for looking at the page locally (DASHBOARD_DEMO=1, ignored in production). */
function demoUsers({ app, sort, page, q }: Pick<UsersRequest, "app" | "sort" | "page" | "q">, since: { joined: string | null; seen: string | null }): UsersPage {
  const all = apps.flatMap((a, i) =>
    Array.from({ length: i === 3 ? 0 : 9 + i * 4 }, (_, n) =>
      toUser(a.slug, {
        id: `demo-${n}`, name: n % 7 === 5 ? null : `Demo Person ${n + 1}`, email: `person${n + 1}@example.com`,
        joined_at: new Date(Date.UTC(2026, 11, 28 - n, 9, i * 7)).toISOString(), last_seen_at: n % 5 === 4 ? null : new Date(Date.UTC(2026, 11, 28, 9 - (n % 9), i)).toISOString(),
        sign_in_method: n % 2 ? "Google" : "Email link", source: ["Google", "YouTube", "Direct", null][n % 4], plan: n % 3 ? "Free" : "Plus", status: "Active",
        details: { Role: "Owner", Country: "India", City: "Pune", "Email confirmed": true, "Sign-ins": n + 2, "First project": "2026-12-20T10:00:00Z" },
      }),
    ),
  ).filter((u) => (!app || u.app === app) && JSON.stringify(u).toLowerCase().includes(q.toLowerCase()) && (!since.joined || (u.joined ?? "") >= since.joined) && (!since.seen || (u.seen ?? "") >= since.seen));
  const skip = (page - 1) * PAGE_SIZE;
  return { users: inOrder(all, sort).slice(skip, skip + PAGE_SIZE), total: all.length, apps: apps.filter((a) => !app || a.slug === app).map((a) => (a.slug === "wonderark" ? { app: a.slug, total: null, problem: PROBLEMS.not_recorded } : { app: a.slug, total: all.filter((u) => u.app === a.slug).length })) };
}
