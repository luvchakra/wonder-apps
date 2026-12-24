import { ANSWERS, COMPANY, type AnswerKey, type Company, type CompanyKey, type Pack } from "./schema";
import { rupees, summary } from "./model";

/**
 * Text in a pack can hold {{raise}} and the like. An answer that isn't there yet becomes a marked
 * gap, "[To add: how much to raise]", so nothing invented can slip into a file.
 */
export type Values = Record<string, string>;

export function valuesOf(p: Pack, c: Company): Values {
  const s = summary(p.model);
  const v: Values = {
    contact: c.contact || "connect@wonderapps.biz",
    legal: c.legal || "[To add: company name and status]",
    founder: c.founder || "The founder",
    need: rupees(s.need),
    lowest: s.lowest,
    breakeven: s.breakEven ?? "after year 3",
    y1revenue: rupees(s.years[0].revenue),
    y2revenue: rupees(s.years[1].revenue),
    y3revenue: rupees(s.years[2].revenue),
    y3customers: count(s.years[2].customers),
    y3margin: `${Math.floor(s.years[2].margin * 100)}%`,
    unit: rupees(s.marginPerCustomer),
  };
  for (const k of Object.keys(ANSWERS) as AnswerKey[]) v[k] = p.answers[k] || `[To add: ${ANSWERS[k].label.toLowerCase()}]`;
  for (const k of ["background", "others"] as CompanyKey[]) v[k] = c[k] || `[To add: ${COMPANY[k].label.toLowerCase()}]`;
  return v;
}

export const count = (n: number) => Math.round(n).toLocaleString("en-IN");

export const fill = (text: string, v: Values) => text.replace(/\{\{([a-z0-9]+)\}\}/gi, (all, k: string) => (Object.hasOwn(v, k) ? v[k] : all));

/** Fills every string inside a value. */
export function fillAll<T>(x: T, v: Values): T {
  if (typeof x === "string") return fill(x, v) as T;
  if (Array.isArray(x)) return x.map((y) => fillAll(y, v)) as T;
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, fillAll(y, v)])) as T;
  return x;
}

/** The questions still open for this pack, in the founder's words. */
export function gaps(p: Pack, c: Company): string[] {
  return [
    ...(Object.keys(ANSWERS) as AnswerKey[]).filter((k) => !p.answers[k]).map((k) => ANSWERS[k].label),
    ...(["founder", "background", "legal"] as CompanyKey[]).filter((k) => !c[k]).map((k) => COMPANY[k].label),
  ];
}

export type Run = { text: string; bold?: boolean; gap?: boolean };
/** **bold** and [To add: …] inside a line. */
export function runs(text: string): Run[] {
  return text
    .split(/(\*\*[^*]+\*\*|\[To add: [^\]]+\])/)
    .filter(Boolean)
    .map((t) => (t.startsWith("**") && t.endsWith("**") && t.length > 4 ? { text: t.slice(2, -2), bold: true } : t.startsWith("[To add: ") ? { text: t, gap: true } : { text: t }));
}
