import { APP_TABS } from "./menu";
import { PORTFOLIO_KEYS } from "./portfolio";

/** Counted in businesses or tenants, so a list of people isn't what is behind them. */
const NOT_PEOPLE = new Set(["wonderark", "wonderid"]);

/** Where a number card leads: numbers of people to the Users list with the same filter, every other one to its own details. */
export function statHref(slug: string, id: string, range: string): string {
  const keys = PORTFOLIO_KEYS[slug] ?? {};
  const plan = APP_TABS.find((t) => t.slug === slug)?.plan;
  const show = id === keys.users ? "all" : id === keys.newUsers && !NOT_PEOPLE.has(slug) ? "new" : id === keys.mau ? "active" : id === "wau" ? "week" : null;
  if (!plan || !show) return `/dashboard/${slug}/${id}?range=${range}`;
  return `/dashboard/users?app=${plan}${show === "all" ? "" : `&show=${show}&range=${range}`}`;
}
