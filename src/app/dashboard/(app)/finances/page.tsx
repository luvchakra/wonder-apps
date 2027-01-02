import type { Metadata } from "next";
import Link from "next/link";
import { BreakdownBars, Card, StatTile } from "@/components/dashboard/parts";
import { address, Entries, Problem, Unreadable, Years } from "@/components/dashboard/finances/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { btn, outline, solid } from "@/components/dashboard/plans/client";
import { appColor } from "@/lib/dashboard/colors";
import { dashboardConfig } from "@/lib/dashboard/config";
import { APP_TABS, appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { zonedDate } from "@/lib/dashboard/window";
import { readFinances } from "@/lib/finances/store";
import { byCategory, byMonth, inYear, summarize, totalText, yearName, yearOf, type Total } from "@/lib/finances/sums";

export const metadata: Metadata = { title: "Finances" };
export const dynamic = "force-dynamic";

const line = { borderColor: "var(--d-line)" };

/** What the apps cost and earn: all of them under Shared, one under its own tab. */
export default async function FinancesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSession();
  const q = await searchParams;
  const tab = appTab(q.app);
  const app = tab?.plan;
  const f = await readFinances();
  if (f.state !== "ok") return <div className="grid grid-cols-1 gap-6"><PageHead title="Finances" /><Problem state={f.state} /></div>;

  const today = zonedDate(new Date(), dashboardConfig.timeZone());
  const now = yearOf(today);
  const year = /^20\d\d$/.test(String(q.year)) ? Number(q.year) : now;
  const mine = app ? f.entries.filter((e) => e.app === app) : f.entries;
  const s = summarize(mine, year, today);
  const color = appColor(tab?.key ?? "");
  const done = mine.filter((e) => e.state !== "planned" && inYear(e.date, year)).sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no);
  const planned = mine.filter((e) => e.state === "planned").sort((a, b) => a.date.localeCompare(b.date));
  // The tiles are in rupees. What has no rupee amount yet is named, never guessed.
  const without = [["Paid", s.spent], ["Received", s.received], ["Next 30 days", s.soon], ["Per month", s.monthly]] as [string, Total][];
  const other = without.filter(([, t]) => Object.keys(t.other).length).map(([l, t]) => `${l}: ${totalText({ inr: 0, other: t.other })}`);
  const rows = [{ key: "wonderapps", plan: "hub", name: "Shared by all apps" }, ...APP_TABS].map((t) => ({ ...t, s: summarize(f.entries.filter((e) => e.app === t.plan), year, today) }));
  const cell = "py-2.5 pl-3 text-right align-top tabular-nums sm:pl-6";
  const numbers = (x: typeof s) => [x.spent, x.received, x.monthly, x.year].map((t, i) => <td key={i} className={cell} style={{ color: "var(--d-ink-2)" }}>{totalText(t)}</td>);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title={app ? "Finances" : "Finances of all apps"} note={app ? "Only this app's own costs. What all apps share is under Shared, Finances." : undefined}>
        <div className="flex flex-wrap gap-2">
          <Link href={address("/new", { app, state: "planned" })} className={btn} style={solid}>Add an upcoming cost</Link>
          <Link href={address("/new", { app })} className={btn} style={outline}>Add a payment</Link>
          <Link href={address("/new", { app, dir: "in" })} className={btn} style={outline}>Add money received</Link>
        </div>
      </PageHead>
      <Unreadable list={f.unreadable} />
      <Years entries={f.entries} year={year} now={now} app={app} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label={`Paid in ${yearName(year)}`} value={s.spent.inr / 100} format="inr" color={color} snapshot href="#done" asOf="today" />
        <StatTile label={`Received in ${yearName(year)}`} value={s.received.inr / 100} format="inr" color={color} snapshot href="#done" asOf="today" />
        <StatTile label="To pay in the next 30 days" value={s.soon.inr / 100} format="inr" color={color} snapshot href="#upcoming" asOf="today" />
        <StatTile label="Running cost per month" value={s.monthly.inr / 100} format="inr" color={color} snapshot href="#upcoming" asOf="today" />
      </div>
      {other.length ? <p className="text-sm" style={{ color: "var(--d-ink-2)" }}>Not in these numbers, because the rupee amount isn&apos;t entered yet. {other.join(". ")}.</p> : null}
      {app ? null : (
        <Card title="Cost of each app" hint="Running cost is what repeats, per month. The next 12 months hold everything expected.">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs" style={{ color: "var(--d-ink-3)" }}><th scope="col" className="pb-2 font-normal">App</th>{[`Paid ${yearName(year)}`, "Received", "Per month", "Next 12 months"].map((h) => <th key={h} scope="col" className="pb-2 pl-3 text-right align-bottom font-normal sm:pl-6">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className="border-t" style={line}>
                    <th scope="row" className="py-2.5 font-medium" style={{ color: "#fff" }}>
                      {r.plan === "hub" ? r.name : <Link href={address("", { app: r.plan, year: year === now ? undefined : year })} className="underline decoration-white/30 underline-offset-4">{r.name}</Link>}
                    </th>
                    {numbers(r.s)}
                  </tr>
                ))}
                <tr className="border-t font-semibold" style={line}><th scope="row" className="py-2.5" style={{ color: "#fff" }}>Total</th>{numbers(s)}</tr>
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Card id="upcoming" title={`Upcoming (${planned.length})`} hint="Open one and choose Mark as done when it is paid. A repeating cost then plans its next one by itself.">
        <Entries list={planned} bills={f.bills} app={app} today={today} empty="Nothing is planned yet." />
      </Card>
      <Card id="done" title={`Paid and received in ${yearName(year)} (${done.length})`}>
        <Entries list={done} bills={f.bills} app={app} today={today} empty="Nothing is entered for this year yet." />
      </Card>
      {s.spent.inr ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card title="What the money went to"><BreakdownBars items={byCategory(mine, year)} color={color} format="inr" /></Card>
          <Card title="Month by month"><BreakdownBars items={byMonth(mine, year)} color={color} format="inr" /></Card>
        </div>
      ) : null}
    </div>
  );
}
