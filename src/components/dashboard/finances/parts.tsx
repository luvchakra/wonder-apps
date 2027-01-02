import Link from "next/link";
import { Card, Empty, Fold } from "@/components/dashboard/parts";
import { btn, outline, solid } from "@/components/dashboard/plans/client";
import { appName, number, REPEATS, type Bill, type Entry } from "@/lib/finances/schema";
import { amountText, missing, yearName, yearOf } from "@/lib/finances/sums";
import type { Finances } from "@/lib/finances/store";

const soft = { color: "var(--d-ink-3)" };
const line = { borderColor: "var(--d-line)" };
export const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const PROBLEM: Record<Exclude<Finances["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Finances aren't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  not_set_up: { title: "The storage for finances isn't set up yet", hint: "Run supabase/migrations/0027_finances.sql in the WonderApps database, then reload this page." },
  error: { title: "The finances couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};
export const Problem = ({ state }: { state: Exclude<Finances["state"], "ok"> }) => <Card title={PROBLEM[state].title} hint={PROBLEM[state].hint}>{null}</Card>;

export function Unreadable({ list }: { list: number[] }) {
  return list.length ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{list.map(number).join(", ")} can&apos;t be shown and {list.length === 1 ? "is" : "are"} in no total, because something in {list.length === 1 ? "it" : "them"} was saved wrongly.</p> : null;
}

/** Keeps `app` and changes the year. */
export const address = (path: string, q: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === undefined || v === "" ? [] : [[k, String(v)]]))).toString();
  return `/dashboard/finances${path}${s ? `?${s}` : ""}`;
};

export function Years({ entries, year, now, path = "", app }: { entries: Entry[]; year: number; now: number; path?: string; app?: string }) {
  const years = [...new Set([now, year, ...entries.filter((e) => e.state !== "planned").map((e) => yearOf(e.date))])].sort((a, b) => b - a);
  return years.length < 2 ? null : (
    <nav aria-label="Financial year" className="flex gap-1.5 overflow-x-auto">
      {years.map((y) => <Link key={y} href={address(path, { app, year: y === now ? undefined : y })} aria-current={y === year ? "page" : undefined} className={`${btn} shrink-0`} style={y === year ? solid : outline}>{yearName(y)}</Link>)}
    </nav>
  );
}

const SHOWN = 12;
/** Entries in rows; each opens its own page. */
export function Entries({ list, bills, app, today, empty }: { list: Entry[]; bills: Bill[]; app?: string; today: string; empty: string }) {
  if (!list.length) return <Empty>{empty}</Empty>;
  const rows = (part: Entry[]) => (
    <ul>
      {part.map((e) => {
        const gaps = missing(e, bills);
        const late = e.state === "planned" && e.date < today;
        return (
          <li key={e.id} className="border-t first:border-t-0" style={line}>
            <Link href={address(`/${e.no}`, { app: app ?? (e.app === "hub" ? undefined : e.app) })} className="grid grid-cols-[1fr_auto] gap-x-4 py-3 transition-colors hover:bg-white/5">
              <span className="min-w-0 break-words text-sm font-medium" style={{ color: "#fff", textDecoration: e.state === "cancelled" ? "line-through" : undefined }}>{e.title}</span>
              <span className="text-right text-sm font-medium tabular-nums" style={{ color: "#fff" }}>{e.dir === "in" ? "+ " : ""}{amountText(e.amount, e.currency)}</span>
              <span className="min-w-0 text-xs" style={soft}>
                {[late ? `Expected ${shortDate(e.date)}, not marked as paid` : shortDate(e.date), e.party, app ? "" : appName(e.app), e.state === "planned" && e.repeat ? REPEATS[e.repeat].toLowerCase() : "", e.state === "cancelled" ? "cancelled" : "", number(e.no)].filter(Boolean).join(" · ")}
                {gaps.length ? <span className="block" style={{ color: "var(--d-ink-2)" }}>Missing: {gaps.join(", ")}</span> : null}
              </span>
              <span className="text-right text-xs tabular-nums" style={soft}>{e.currency !== "INR" && e.inr !== null ? amountText(e.inr, "INR") : ""}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
  const first = list.length > SHOWN + 2 ? list.slice(0, SHOWN) : list;
  return <>{rows(first)}{first.length < list.length ? <Fold title={`${list.length - first.length} more`}>{rows(list.slice(first.length))}</Fold> : null}</>;
}
