import { SOURCES, type MemberRow } from "@/lib/marketing/members";
import type { SiteUsage } from "@/lib/dashboard/types";
import { addDays } from "@/lib/dashboard/window";
import { isToolRow, toolUses, type ToolUse, type UseRow } from "@/lib/usage/uses";

/** Daily totals: `day|what was counted` → how many. Nothing here can describe a person. */
export type Counts = Record<string, number>;
export type Added = { what: string; n: number };

/** Older days are left alone: a total that changes there is a correction, not news. */
export const NOTICE_DAYS = 7;

const add = (c: Counts, key: string, n: number) => void (c[key] = (c[key] ?? 0) + n);

export function memberCounts(rows: MemberRow[], from: string): Counts {
  const c: Counts = {};
  for (const r of rows) if (r.day >= from) add(c, `${r.day}|${r.source}|${r.campaign}`, r.members);
  return c;
}

/** Every step of using a tool. Rows without a detail keep the short key they always had. */
export function toolCounts(rows: SiteUsage["rows"], from: string): Counts {
  const c: Counts = {};
  for (const r of rows) if (r.day >= from && isToolRow(r)) add(c, `${r.day}|${r.kind}|${r.name}${r.detail ? `|${r.detail}` : ""}`, r.n);
  return c;
}

const asRow = ([key, n]: [string, number]): UseRow => {
  const [day, kind, name, ...detail] = key.split("|");
  return { day, kind, name, detail: detail.join("|"), n };
};

export const sameCounts = (a: Counts, b: Counts) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, n]) => b[k] === n);

function rises(seen: Counts, now: Counts, from: string): [string, number][] {
  return Object.entries(now).flatMap(([k, n]) => (k.slice(0, 10) >= from && n > (seen[k] ?? 0) ? [[k, n - (seen[k] ?? 0)] as [string, number]] : []));
}

function grouped(l: Added[]): Added[] {
  const by = new Map<string, number>();
  for (const x of l) by.set(x.what, (by.get(x.what) ?? 0) + x.n);
  return [...by].map(([what, n]) => ({ what, n })).sort((a, b) => b.n - a.n || a.what.localeCompare(b.what));
}

/**
 * New accounts since the last check, by where they came from. Compared per day, because an app can learn the
 * source a moment after the account is made: that moves an account from "Not known" to "YouTube" and is no new account.
 */
export function newAccounts(seen: Counts, now: Counts, from: string): Added[] {
  const perDay = (c: Counts) => {
    const d: Counts = {};
    for (const [k, n] of Object.entries(c)) add(d, k.slice(0, 10), n);
    return d;
  };
  const before = perDay(seen);
  const out: Added[] = [];
  for (const [day, total] of Object.entries(perDay(now))) {
    let left = day >= from ? total - (before[day] ?? 0) : 0;
    // A known source first: it is the likelier one when an older account's source also became known.
    const l = rises(seen, now, from).filter(([k]) => k.startsWith(day)).sort(([a], [b]) => Number(a.includes("|unknown|")) - Number(b.includes("|unknown|")));
    for (const [k, n] of l) {
      if (left <= 0) break;
      const [, source, campaign] = k.split("|");
      const take = Math.min(left, n);
      out.push({ what: `${SOURCES[source as keyof typeof SOURCES] ?? SOURCES.other}${campaign ? `, link "${campaign}"` : ""}`, n: take });
      left -= take;
    }
  }
  return grouped(out);
}

export type ToolNews = ToolUse & { today: number; week: number; weekSaved: number };

/** Tools used since the last check, with how often each was used today and in the last seven days. */
export function newToolUses(seen: Counts, now: Counts, from: string, today: string): ToolNews[] {
  const week = toolUses(Object.entries(now).map(asRow)).filter((u) => u.day >= addDays(today, -6) && u.day <= today);
  // The day is left out, so a use just before midnight and one just after are one entry.
  return toolUses(rises(seen, now, from).map((r) => ({ ...asRow(r), day: "" }))).map((u) => {
    const same = week.filter((x) => x.tool === u.tool);
    const sum = (l: ToolUse[], k: "uses" | "saved") => l.reduce((s, x) => s + x[k], 0);
    return { ...u, today: sum(same.filter((x) => x.day === today), "uses"), week: sum(same, "uses"), weekSaved: sum(same, "saved") };
  });
}
