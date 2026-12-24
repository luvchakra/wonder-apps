import type { ModelInputs } from "./schema";

/**
 * The three-year model behind each deck's money slide and the workbook. Everything follows from
 * the inputs, so the deck, the page and the workbook always show the same numbers. The workbook
 * (xlsx.ts) repeats these steps as formulas; tests/pitch checks that both agree.
 */

export const MONTHS = 36;

/** What each case changes. The workbook has the same table, and a switch between them. */
export const CASES = [
  { name: "Plan", customers: 1, churn: 1, ai: 1 },
  { name: "Slow", customers: 0.6, churn: 1.3, ai: 1 },
  { name: "Costly AI", customers: 1, churn: 1, ai: 2 },
] as const;

export type Month = { i: number; year: 0 | 1 | 2; label: string; added: number; lost: number; customers: number; revenue: number; direct: number; gross: number; marketing: number; team: number; overhead: number; net: number; cash: number };

export function monthLabel(start: string, i: number) {
  const [y, m] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + i, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function runModel(a: ModelInputs, k: (typeof CASES)[number] = CASES[0]): Month[] {
  const out: Month[] = [];
  let customers = 0;
  let added = 0;
  let cash = 0;
  for (let i = 0; i < MONTHS; i++) {
    const year = Math.floor(i / 12) as 0 | 1 | 2;
    added = i === 0 ? a.firstNew * k.customers : added * (1 + a.growth[year]);
    const lost = customers * Math.min(1, a.churn * k.churn);
    customers = customers + added - lost;
    const revenue = customers * a.price;
    const direct = revenue * a.feePct + customers * (a.aiCost * k.ai + a.supportCost);
    const gross = revenue - direct;
    const marketing = added * a.acquisition;
    const team = a.people[year] * a.salary;
    const overhead = a.overhead[year] + (i === 0 ? a.setup : 0);
    const net = gross - marketing - team - overhead;
    cash += net;
    out.push({ i, year, label: monthLabel(a.start, i), added, lost, customers, revenue, direct, gross, marketing, team, overhead, net, cash });
  }
  return out;
}

export function summary(a: ModelInputs, k: (typeof CASES)[number] = CASES[0]) {
  const m = runModel(a, k);
  const sum = (y: number, f: (x: Month) => number) => m.filter((x) => x.year === y).reduce((s, x) => s + f(x), 0);
  const years = [0, 1, 2].map((y) => {
    const revenue = sum(y, (x) => x.revenue);
    const gross = sum(y, (x) => x.gross);
    return { revenue, gross, costs: sum(y, (x) => x.marketing + x.team + x.overhead), net: sum(y, (x) => x.net), customers: m[y * 12 + 11].customers, margin: revenue ? gross / revenue : 0 };
  });
  const low = m.reduce((p, x) => (x.cash < p.cash ? x : p), m[0]);
  // The first month from which every later month at least breaks even.
  let even: Month | null = null;
  for (const x of [...m].reverse()) {
    if (x.net < 0) break;
    even = x;
  }
  return { years, need: Math.max(0, -low.cash), lowest: low.label, breakEven: even?.label ?? null, marginPerCustomer: a.price * (1 - a.feePct) - a.aiCost * k.ai - a.supportCost };
}

/** Rupees the way an Indian investor reads them. */
export function rupees(n: number): string {
  const s = n < 0 ? "-" : "";
  const v = Math.abs(n);
  if (v >= 9_995_000) return `${s}₹${trim(v / 1e7)} crore`;
  if (v >= 99_950) return `${s}₹${trim(v / 1e5)} lakh`;
  return `${s}₹${Math.round(v).toLocaleString("en-IN")}`;
}
const trim = (x: number) => (x >= 100 ? Math.round(x).toLocaleString("en-IN") : x.toFixed(1).replace(/\.0$/, ""));

/** "home" → "homes", "family" → "families", for the few words that name a customer. */
export const plural = (word: string) => word.replace(/([^aeiou])y$/, "$1ie") + "s";
