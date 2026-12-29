import { APP_HOSTS, pageName } from "@/lib/usage/events";
import type { AppDashboard, SiteUsage, UsageKind, Window } from "../types";
import { addDays, zonedDate } from "../window";

/**
 * WonderApps itself: how this site is used. Unlike the products it has no database of its own to query;
 * its metrics are worked out from the daily totals the site keeps (private.site_usage, migration 0019).
 */

const bounds = (w: Window) => ({
  start: zonedDate(w.start, w.tz),
  end: zonedDate(new Date(w.end.getTime() - 1), w.tz),
  prev: zonedDate(w.prevStart, w.tz),
});
type Row = SiteUsage["rows"][number];
type Pick = (r: Row) => boolean;

const total = (rows: Row[], pick: Pick, from: string, to: string) => rows.reduce((s, r) => (r.day >= from && r.day <= to && pick(r) ? s + r.n : s), 0);

/** Days before counting began are unknown, never zero: no value then (undefined; a null would be stored as 0), and no comparison with them. */
const count = (pick: Pick) => (u: SiteUsage, w: Window) => {
  const { start, end, prev } = bounds(w);
  if (!u.since || u.since > end) return [];
  return [{ value: total(u.rows, pick, start, end), prev: u.since <= prev ? total(u.rows, pick, prev, addDays(start, -1)) : undefined }];
};
const share = (part: Pick, whole: Pick) => (u: SiteUsage, w: Window) => {
  const pct = (from: string, to: string) => {
    const all = total(u.rows, whole, from, to);
    return all ? (100 * total(u.rows, (r) => whole(r) && part(r), from, to)) / all : undefined;
  };
  const { start, end, prev } = bounds(w);
  return [{ value: pct(start, end), prev: u.since && u.since <= prev ? pct(prev, addDays(start, -1)) : undefined }];
};
const daily = (pick: Pick) => (u: SiteUsage, w: Window) => {
  const { start, end } = bounds(w);
  const out: { day: string; value: number }[] = [];
  if (u.since) for (let d = u.since > start ? u.since : start; d <= end; d = addDays(d, 1)) out.push({ day: d, value: total(u.rows, pick, d, d) });
  return out;
};
const by = (pick: Pick, label: (r: Row) => string) => (u: SiteUsage, w: Window) => {
  const { start, end } = bounds(w);
  const sums = new Map<string, number>();
  for (const r of u.rows) if (r.day >= start && r.day <= end && pick(r)) sums.set(label(r), (sums.get(label(r)) ?? 0) + r.n);
  return [...sums].map(([l, value]) => ({ label: l, value }));
};

const is = (kind: UsageKind): Pick => (r) => r.kind === kind;
const toolOpened: Pick = (r) => r.kind === "view" && r.name.startsWith("/tools/");
const appName = (slug: string) => Object.values(APP_HOSTS).find((a) => a.slug === slug)?.name ?? slug;

export const wonderapps: AppDashboard = {
  slug: "wonderapps",
  source: "site",
  envVar: "PROGRESS_WRITE_KEY",
  focus: "Visits from Google, tools used to the end, and clicks to the apps.",
  activeDefinition:
    "Daily totals only, with no cookies and nothing about a person, so this shows visits and not how many different people came. A visit counts once someone touches, scrolls or types. Search robots, programs that only open links, automatic tests and any browser that has been signed in to this portal are left out.",
  sections: {
    audience: { title: "Where visits come from", blurb: "The websites that send people here, and what they use." },
    engagement: { title: "Pages and free tools", blurb: "What people open, and whether they finish." },
    product: { title: "Clicks to the apps", blurb: "What this site sends on to each app." },
  },
  metrics: [
    { id: "visits", kind: "stat", section: "audience", format: "int", headline: true, label: "Visits", hint: "Arrivals from another website, a typed address or a bookmark. Reloading or moving between pages here doesn't add one.", from: count(is("visit")) },
    { id: "page-views", kind: "stat", section: "engagement", format: "int", headline: true, label: "Pages viewed", hint: "Every time a public page was shown.", from: count(is("view")) },
    { id: "tools-opened", kind: "stat", section: "engagement", format: "int", headline: true, label: "Tool pages opened", hint: "Views of the free tools' own pages.", from: count(toolOpened) },
    { id: "tools-finished", kind: "stat", section: "engagement", format: "int", headline: true, label: "Tools used to the end", hint: "A result was saved. Counted once per opened tool page.", from: count(is("done")) },
    { id: "app-clicks", kind: "stat", section: "product", format: "int", headline: true, label: "Clicks to the apps", hint: "Links from this site to one of our apps, ads included.", from: count(is("click")) },
    { id: "phone-share", kind: "stat", section: "audience", format: "pct", good: "neutral", headline: true, label: "Visits from phones", hint: "Share of visits made on a phone.", from: share((r) => r.detail === "Phone", is("visit")) },

    { id: "visits-per-day", kind: "series", section: "audience", format: "int", style: "bars", fromFirstPoint: true, label: "Visits per day", hint: "Starts on the first day that was counted.", from: daily(is("visit")) },
    { id: "sources", kind: "breakdown", section: "audience", format: "int", label: "Where visitors came from", hint: "“Direct or unknown” is a typed address, a bookmark, or an app that doesn't say.", from: by(is("visit"), (r) => r.name) },
    { id: "devices", kind: "breakdown", section: "audience", format: "int", label: "Phone, tablet or computer", from: by(is("visit"), (r) => r.detail) },

    { id: "top-pages", kind: "breakdown", section: "engagement", format: "int", label: "Most viewed pages", from: by(is("view"), (r) => pageName(r.name)) },
    {
      id: "tool-funnel", kind: "funnel", section: "engagement", label: "From opening a tool to saving a result", hint: "Each step is counted once per opened tool page.",
      from: (u, w) => [["Tool page opened", toolOpened], ["File added", is("file")], ["Result saved", is("done")]].map(([label, pick], step) => ({ step, label, value: count(pick as Pick)(u, w)[0]?.value ?? 0 })),
    },
    { id: "tools-opened-by", kind: "breakdown", section: "engagement", format: "int", label: "Tools opened", from: by(toolOpened, (r) => pageName(r.name)) },
    { id: "tools-finished-by", kind: "breakdown", section: "engagement", format: "int", label: "Tools used to the end", from: by(is("done"), (r) => pageName(r.name)) },

    { id: "tool-users-from", kind: "breakdown", section: "engagement", format: "int", label: "Where tool users came from", hint: "Files added to a tool, by the kind of website the visit came from.", from: by((r) => r.kind === "file" && !!r.detail.split("|")[1], (r) => r.detail.split("|")[1]) },
    { id: "tool-errors-by", kind: "breakdown", section: "engagement", format: "int", label: "Tools that showed an error", hint: "Counted once per opened tool page.", from: by(is("failed"), (r) => pageName(r.name)) },

    { id: "clicks-by-app", kind: "breakdown", section: "product", format: "int", label: "Clicks to each app", from: by(is("click"), (r) => appName(r.name)) },
    { id: "clicks-by-page", kind: "breakdown", section: "product", format: "int", label: "Pages the clicks came from", from: by(is("click"), (r) => pageName(r.detail)) },
  ],
};
