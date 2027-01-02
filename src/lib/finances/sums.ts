import { CATEGORIES, MONTHS, type Bill, type Entry, type EntryData } from "./schema";

/** Sums over the finance entries. An amount whose rupee value isn't known is counted apart, never guessed. */
export const rupees = (e: EntryData): number | null => (e.currency === "INR" ? e.amount : e.inr);
export type Total = { inr: number; /** Amounts without a rupee value, by currency. */ other: Record<string, number> };
export function total(list: EntryData[]): Total {
  const t: Total = { inr: 0, other: {} };
  for (const e of list) {
    const r = rupees(e);
    if (r === null) t.other[e.currency] = (t.other[e.currency] ?? 0) + e.amount;
    else t.inr += r;
  }
  return t;
}

const SIGN: Record<string, string> = { INR: "₹", USD: "US$", EUR: "€", GBP: "£" };
export const amountText = (minor: number, currency: string) =>
  `${SIGN[currency] ?? currency}${(minor / 100).toLocaleString(currency === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const totalText = (t: Total) => [t.inr || !Object.keys(t.other).length ? amountText(t.inr, "INR") : "", ...Object.entries(t.other).map(([c, n]) => amountText(n, c))].filter(Boolean).join(" + ");

/** "1,234.50" as paise. Null when it isn't an amount. */
export function parseAmount(s: string): number | null {
  const clean = s.replace(/[,\s₹$€£]/g, "");
  return /^\d{1,11}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}

/** Indian financial year: April to March. 2026 is 2026-27. */
export const yearOf = (day: string) => Number(day.slice(0, 4)) - (day.slice(5, 7) < "04" ? 1 : 0);
export const yearName = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
export const inYear = (day: string, y: number) => yearOf(day) === y;

export function addMonths(day: string, months: number, anchor = 0): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(anchor || d, last))).toISOString().slice(0, 10);
}
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

/** The next one of a repeating cost: expected at the same price, with nothing of this bill. */
export function nextOf(e: EntryData): EntryData | null {
  if (!e.repeat) return null;
  const anchor = e.anchor || Number(e.date.slice(8));
  return { ...e, state: "planned", date: addMonths(e.date, MONTHS[e.repeat], anchor), anchor, billNo: "", billDate: "", ref: "", tds: 0, note: "", reason: "" };
}

/** Everything expected up to a day, with each repeat of a repeating cost. What is overdue is in it too. */
export function expected(list: EntryData[], until: string): EntryData[] {
  const out: EntryData[] = [];
  for (const e of list) {
    if (e.state !== "planned") continue;
    for (let x: EntryData | null = e, n = 0; x && x.date <= until && n < 400; x = nextOf(x), n++) out.push(x);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const money = (list: EntryData[], dir: "out" | "in") => list.filter((e) => e.dir === dir);

export type Summary = { spent: Total; received: Total; soon: Total; year: Total; monthly: Total };
/** `spent` and `received` in the financial year (money the founder puts in isn't earned, so it is in neither); what is to be paid in 30 days and 12 months; what the repeating costs are per month. */
export function summarize(entries: EntryData[], year: number, today: string): Summary {
  const done = entries.filter((e) => e.state === "paid" && inYear(e.date, year));
  const out = money(entries, "out");
  const perMonth = out.filter((e) => e.state === "planned" && e.repeat).map((e) => ({ ...e, amount: Math.round(e.amount / MONTHS[e.repeat]), inr: e.inr === null ? null : Math.round(e.inr / MONTHS[e.repeat]) }));
  return { spent: total(money(done, "out")), received: total(money(done, "in").filter((e) => e.category !== "capital")), soon: total(expected(out, addDays(today, 30))), year: total(expected(out, addDays(addMonths(today, 12), -1))), monthly: total(perMonth) };
}

const by = <K extends string>(list: EntryData[], key: (e: EntryData) => K) => {
  const m = new Map<K, EntryData[]>();
  for (const e of list) m.set(key(e), [...(m.get(key(e)) ?? []), e]);
  return m;
};
/** Costs of a year by kind, highest first, in rupees. */
export const byCategory = (entries: EntryData[], year: number) =>
  [...by(entries.filter((e) => e.state === "paid" && e.dir === "out" && inYear(e.date, year)), (e) => e.category)].map(([c, l]) => ({ label: CATEGORIES[c], value: total(l).inr / 100 })).filter((x) => x.value).sort((a, b) => b.value - a.value);
/** Costs of a year by month, in rupees, April first. */
export const byMonth = (entries: EntryData[], year: number) =>
  [...by(entries.filter((e) => e.state === "paid" && e.dir === "out" && inYear(e.date, year)), (e) => e.date.slice(0, 7))].sort(([a], [b]) => a.localeCompare(b)).map(([m, l]) => ({ label: monthName(m), value: total(l).inr / 100 }));
export const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

/** A bill counts in the month it is dated; without a bill date, in the month of payment. */
export const taxDay = (e: EntryData) => e.billDate || e.date;
/** Something that happened: paid, or billed and still to pay. */
export const happened = (e: EntryData) => e.state === "paid" || (e.state === "planned" && !!e.billNo && !!e.billDate);

export type GstMonth = {
  month: string;
  /** What we bought with GST on the bill. */
  bought: { taxable: number; igst: number; cgst: number; sgst: number; /** Of that, tax marked as claimable. */ claim: number };
  reverse: { taxable: number; igst: number; cgst: number; sgst: number; claim: number };
  sold: { taxable: number; igst: number; cgst: number; sgst: number };
  /** Entries whose GST isn't checked, or whose rupee value isn't known: they are in none of the numbers. */
  open: number;
};
export function gstMonths(entries: EntryData[], year: number): GstMonth[] {
  const months = by(entries.filter((e) => happened(e) && e.category !== "capital" && inYear(taxDay(e), year)), (e) => taxDay(e).slice(0, 7));
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, list]) => {
    const zero = () => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0, claim: 0 });
    const row = { month, bought: zero(), reverse: zero(), sold: zero(), open: 0 };
    for (const e of list) {
      const r = inRupees(e);
      if (e.gst === "unknown" || !r) { row.open++; continue; }
      if (e.gst === "none" && e.dir === "out") continue;
      // A refund takes its tax off what we bought.
      const refund = e.category === "refund";
      if (refund && e.gst === "none") continue;
      const sign = refund ? -1 : 1;
      const to = e.dir === "in" && !refund ? row.sold : e.gst === "reverse" ? row.reverse : row.bought;
      to.taxable += sign * (e.gst === "none" ? r.amount : r.taxable);
      to.igst += sign * r.igst;
      to.cgst += sign * r.cgst;
      to.sgst += sign * r.sgst;
      if (e.credit === "yes") to.claim += sign * (r.igst + r.cgst + r.sgst);
    }
    return row;
  });
}

/** The tax parts in rupees, at the rate the bank used. Null when the rupee value isn't known. */
export function inRupees(e: EntryData) {
  const r = rupees(e);
  if (r === null || !e.amount) return null;
  const at = (n: number) => (r === e.amount ? n : Math.round((n * r) / e.amount));
  return { amount: r, taxable: at(e.taxable), igst: at(e.igst), cgst: at(e.cgst), sgst: at(e.sgst) };
}

/** What an auditor would ask for and isn't there. */
export function missing(e: Entry, bills: Bill[]): string[] {
  if (!happened(e)) return [];
  const tax = e.category !== "capital";
  return [
    tax && !bills.some((b) => b.entry === e.id) && "the bill",
    tax && !e.billNo && "bill number",
    rupees(e) === null && "amount in rupees",
    tax && e.gst === "unknown" && "GST",
    e.gst === "charged" && !e.gstin && (e.dir === "out" ? "supplier's GSTIN" : false),
    e.state === "paid" && !e.paidBy && "which account",
  ].filter((x): x is string => !!x);
}

const LABELS: Partial<Record<keyof EntryData, string>> = { dir: "direction", state: "status", title: "what for", party: "who", inr: "rupees", billNo: "bill number", billDate: "bill date", gst: "GST", gstin: "GSTIN", sac: "SAC or HSN", taxable: "before tax", cgst: "CGST", sgst: "SGST", igst: "IGST", credit: "claim the GST", tds: "TDS", paidBy: "account", ref: "payment reference" };
const MONEY = ["amount", "inr", "taxable", "cgst", "sgst", "igst", "tds"];
/** One change in words: "amount: 100 → 120". */
export function changes(before: Partial<EntryData> | undefined, after: Partial<EntryData>): string {
  if (!before) return "Added";
  const show = (k: string, v: unknown) => (v === null || v === "" || v === undefined ? "empty" : MONEY.includes(k) ? (Number(v) / 100).toFixed(2) : String(v));
  const keys = (Object.keys({ ...before, ...after }) as (keyof EntryData)[]).filter((k) => before[k] !== after[k] && k !== "anchor");
  return keys.map((k) => `${LABELS[k] ?? k}: ${show(k, before[k])} → ${show(k, after[k])}`).join("; ") || "Saved without a change";
}
