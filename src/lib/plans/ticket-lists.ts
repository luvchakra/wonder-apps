import { openBlockersOf } from "./ticket-links";
import { STANDS, standOf, type Stand } from "./ticket-summary";
import { commentsOf, isCustomer, OWNER, PRIORITY, priorityOf, SEVERITY, sortTickets, TYPE, type Ticket } from "./tickets";

/**
 * What the ticket list shows: a filter and an order for every column. A view lives in the page's
 * address, and a saved list is that same address with a name (the `lists` plan records).
 */

type Ctx = { apps: { id: string; name: string }[]; /** YYYY-MM-DD in India */ today: string };
type Order = string | number | null;
export type Column = {
  key: string;
  label: string;
  /** What the filter offers: [value, label]. The text columns have none. */
  choices?: (c: Ctx) => [string, string][];
  /** The choices this ticket belongs to. */
  values?: (t: Ticket, c: Ctx) => string[];
  /** Null sorts last in both directions. */
  order: (t: Ticket, c: Ctx) => Order;
  /** The names of the two directions. */
  ways: [string, string];
};

const AZ: [string, string] = ["A to Z", "Z to A"];
const pairs = (o: Record<string, string> | readonly string[]) => Object.entries(o) as [string, string][];
const appName = (id: string, c: Ctx) => c.apps.find((a) => a.id === id)?.name ?? id;
const stands = Object.keys(STANDS) as Stand[];
const NONE = "none";

const indiaDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
/** Whole days from `a` to `b`, both YYYY-MM-DD. */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function dueIn(t: Ticket, { today }: Ctx) {
  if (!t.due) return [NONE];
  const d = daysBetween(today, t.due);
  return ["any", ...(d < 0 ? ["late"] : []), ...(d >= 0 && d <= 7 ? ["week"] : []), ...(d >= 0 && d <= 30 ? ["month"] : [])];
}
function changedIn(t: Ticket, { today }: Ctx) {
  const d = daysBetween(indiaDay(t.updatedAt), today);
  return [...(d <= 0 ? ["today"] : []), ...(d <= 7 ? ["week"] : []), ...(d <= 30 ? ["month"] : ["older"])];
}

export const COLUMNS: Column[] = [
  { key: "number", label: "Number", order: (t) => t.id, ways: ["Lowest first", "Highest first"] },
  { key: "title", label: "Ticket", order: (t) => t.title.toLowerCase(), ways: AZ },
  { key: "apps", label: "App", choices: (c) => c.apps.map((a) => [a.id, a.name]), values: (t) => [t.app], order: (t, c) => appName(t.app, c), ways: AZ },
  { key: "type", label: "Type", choices: () => [...pairs(TYPE), [NONE, "Not set"]], values: (t) => [...new Set([t.type ?? NONE, ...(isCustomer(t) ? ["customer"] : [])])], order: (t) => (t.type ? TYPE[t.type] : null), ways: AZ },
  { key: "priority", label: "Priority", choices: () => pairs(PRIORITY), values: (t) => [String(priorityOf(t))], order: priorityOf, ways: ["Urgent first", "Low first"] },
  { key: "severity", label: "Severity", choices: () => [...pairs(SEVERITY), [NONE, "Not set"]], values: (t) => [t.severity === undefined ? NONE : String(t.severity)], order: (t) => t.severity ?? null, ways: ["Critical first", "Minor first"] },
  { key: "status", label: "Status", choices: () => pairs(STANDS), values: (t) => [standOf(t)], order: (t) => stands.indexOf(standOf(t)), ways: ["To do first", "Done first"] },
  { key: "owner", label: "Owner", choices: () => pairs(OWNER), values: (t) => (t.who === "both" ? ["both", "you", "claude"] : [t.who]), order: (t) => OWNER[t.who], ways: AZ },
  { key: "due", label: "Due", choices: () => [["late", "Overdue"], ["week", "In the next 7 days"], ["month", "In the next 30 days"], ["any", "Has a date"], [NONE, "No date"]], values: dueIn, order: (t) => t.due || null, ways: ["Soonest first", "Latest first"] },
  { key: "comments", label: "Comments", choices: () => [[NONE, "None"], ["few", "1 to 4"], ["many", "5 or more"]], values: (t) => { const n = commentsOf(t).length; return [n === 0 ? NONE : n < 5 ? "few" : "many"]; }, order: (t) => commentsOf(t).length, ways: ["Fewest first", "Most first"] },
  { key: "updated", label: "Changed", choices: () => [["today", "Today"], ["week", "In the last 7 days"], ["month", "In the last 30 days"], ["older", "Longer ago"]], values: changedIn, order: (t) => -Date.parse(t.updatedAt), ways: ["Newest first", "Oldest first"] },
];
export const column = (key: string) => COLUMNS.find((c) => c.key === key);

/** Quick choices above the list. The first four are groups: each stands alone, and "open" is the start. */
export const GROUPS = { open: "Open", active: "Not parked", blocked: "Blocked", all: "All" } as const;
type Group = keyof typeof GROUPS;
const isGroup = (s: string): s is Group => Object.hasOwn(GROUPS, s);
export const QUICK: [string, string][] = [["open", GROUPS.open], ["active", GROUPS.active], ["you", STANDS.you], ["doing", STANDS.doing], ["blocked", GROUPS.blocked], ["parked", STANDS.parked], ["done", STANDS.done], ["all", GROUPS.all]];

export type View = {
  /** Per column, the choices ticked; a ticket needs one of them. `status` always holds something. */
  picked: Record<string, string[]>;
  /** Part of a ticket number. */
  number: string;
  /** Null: open first, then parked, then done, each by priority. */
  sort: { key: string; down: boolean } | null;
};

/** Reads an address. Anything it doesn't know is left out, so an old or edited address still opens. */
export function parseView(params: URLSearchParams, c: Ctx): View {
  const picked: View["picked"] = {};
  for (const col of COLUMNS) {
    if (!col.choices) continue;
    // Links from the summary name one app as `app`; the server reads that one to open the app's own tab.
    const raw = params.get(col.key) ?? (col.key === "apps" ? params.get("app") : null) ?? "";
    const known = col.choices(c).map(([v]) => v);
    const values = [...new Set(raw.split(","))].filter((v) => known.includes(v));
    if (values.length) picked[col.key] = values;
  }
  const group = params.get("status") ?? "";
  if (!picked.status) picked.status = [isGroup(group) ? group : "open"];
  const sort = params.get("sort") ?? "";
  const key = sort.replace(/^-/, "");
  return { picked, number: (params.get("number") ?? "").slice(0, 20), sort: column(key) ? { key, down: sort.startsWith("-") } : null };
}

/** The view as an address, always in the same order, so two equal views give the same text. */
export function viewQuery(v: View): string {
  const p = new URLSearchParams();
  for (const { key } of COLUMNS) {
    if (key === "number") { if (v.number) p.set(key, v.number); continue; }
    const values = v.picked[key];
    if (values?.length && !(key === "status" && values[0] === "open")) p.set(key, [...values].sort().join(","));
  }
  if (v.sort) p.set("sort", `${v.sort.down ? "-" : ""}${v.sort.key}`);
  return p.toString().replaceAll("%2C", ",");
}

/** Ticks or unticks one choice. Ticking a status ends a group such as "Open"; unticking the last one brings "Open" back. */
export function toggle(v: View, key: string, value: string): View {
  const now = (v.picked[key] ?? []).filter((x) => key !== "status" || !isGroup(x));
  const next = now.includes(value) ? now.filter((x) => x !== value) : [...now, value];
  return { ...v, picked: { ...v.picked, [key]: next.length || key !== "status" ? next : ["open"] } };
}

export const inStatus = (t: Ticket, picked: string[], all: Ticket[]) =>
  picked.some((s) => (s === "all" ? true : s === "open" ? t.status !== "done" : s === "active" ? t.status !== "done" && !t.parked : s === "blocked" ? openBlockersOf(t, all).length > 0 : standOf(t) === s));

/** The tickets a view shows. `skip` leaves one column's filter out, to count what its other choices would give. */
export function filterTickets(tickets: Ticket[], v: View, q: string, c: Ctx, skip?: string): Ticket[] {
  const needle = q.trim().toLowerCase();
  const number = v.number.trim().toLowerCase();
  return tickets.filter(
    (t) =>
      (!number || t.id.includes(number)) &&
      (!needle || [t.id, t.title, t.next, t.fix, t.why, t.area].join(" ").toLowerCase().includes(needle)) &&
      COLUMNS.every((col) => {
        const want = v.picked[col.key];
        if (!col.values || col.key === skip || !want?.length) return true;
        if (col.key === "status") return inStatus(t, want, tickets);
        const has = col.values(t, c);
        return want.some((x) => has.includes(x));
      }),
  );
}

export function sortView(l: Ticket[], sort: View["sort"], c: Ctx): Ticket[] {
  const usual = sortTickets(l);
  const col = sort && column(sort.key);
  if (!col) return usual;
  const by = sort.down ? -1 : 1;
  const keyed = usual.map((t) => ({ t, k: col.order(t, c) }));
  // Equal ones keep the usual order, because sorting is stable.
  return keyed
    .sort((a, b) => (a.k === null || b.k === null ? Number(a.k === null) - Number(b.k === null) : by * (typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : String(a.k).localeCompare(String(b.k), "en", { numeric: true }))))
    .map((x) => x.t);
}

/** What a view narrows, in words, one entry per column that filters or sorts. */
export function inWords(v: View, c: Ctx): { key: string; text: string }[] {
  const out = COLUMNS.flatMap((col) => {
    if (col.key === "number") return v.number ? [{ key: col.key, text: `Number has “${v.number}”` }] : [];
    const want = v.picked[col.key] ?? [];
    if (!want.length || want.some(isGroup)) return [];
    return [{ key: col.key, text: `${col.label}: ${col.choices!(c).filter(([k]) => want.includes(k)).map(([, l]) => l).join(", ")}` }];
  });
  const col = v.sort && column(v.sort.key);
  return col ? [...out, { key: "sort", text: `Sorted by ${col.label.toLowerCase()}, ${col.ways[v.sort!.down ? 1 : 0].replace(/^[A-Z](?! to)/, (x) => x.toLowerCase())}` }] : out;
}

/** The view without one column's filter, or without its order. */
export function without(v: View, key: string): View {
  if (key === "sort") return { ...v, sort: null };
  if (key === "number") return { ...v, number: "" };
  return { ...v, picked: { ...v.picked, [key]: key === "status" ? ["open"] : [] } };
}
