import type { Metadata } from "next";
import { Card, Empty } from "@/components/dashboard/parts";
import { ClosePeriod, Download } from "@/components/dashboard/finances/client";
import { Entries, Problem, shortDate, Unreadable, Years } from "@/components/dashboard/finances/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { dashboardConfig } from "@/lib/dashboard/config";
import { appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { zonedDate } from "@/lib/dashboard/window";
import { readFinances } from "@/lib/finances/store";
import { amountText, gstMonths, happened, inYear, missing, monthName, taxDay, yearName, yearOf } from "@/lib/finances/sums";

export const metadata: Metadata = { title: "GST and audit" };
export const dynamic = "force-dynamic";

/** Everything an accountant asks for: the file to send, GST by month, what is missing, and closing a period. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSession();
  const q = await searchParams;
  const app = appTab(q.app)?.plan;
  const f = await readFinances();
  if (f.state !== "ok") return <div className="grid grid-cols-1 gap-6"><PageHead title="GST and audit" /><Problem state={f.state} /></div>;

  const today = zonedDate(new Date(), dashboardConfig.timeZone());
  const now = yearOf(today);
  const year = /^20\d\d$/.test(String(q.year)) ? Number(q.year) : now;
  const mine = app ? f.entries.filter((e) => e.app === app) : f.entries;
  const months = gstMonths(mine, year);
  const gaps = mine.filter((e) => happened(e) && inYear(taxDay(e), year) && missing(e, f.bills).length).sort((a, b) => a.date.localeCompare(b.date));
  const tax = (r: { igst: number; cgst: number; sgst: number }) => r.igst + r.cgst + r.sgst;
  const cell = "py-2.5 pl-3 text-right align-top tabular-nums sm:pl-6";
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="GST and audit" note={app ? "For this app only." : "For all apps together."} />
      <Unreadable list={f.unreadable} />
      <Years entries={f.entries} year={year} now={now} path="/audit" app={app} />
      <Card title={`File for the accountant, ${yearName(year)}`} hint="An Excel file with every transaction, GST by month, the cost of each app, what is missing and every change made, with all bills beside it.">
        <Download entries={mine} bills={f.bills} year={year} today={today} />
      </Card>
      <Card title="GST by month" hint="In rupees, by the date on the bill. Your accountant decides what applies and what can be claimed.">
        {months.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs" style={{ color: "var(--d-ink-3)" }}><th scope="col" className="pb-2 font-normal">Month</th>{["GST on our bills", "Of that, to claim", "GST we pay (reverse charge)", "GST on our sales", "Not counted yet"].map((h) => <th key={h} scope="col" className="min-w-24 pb-2 pl-3 text-right align-bottom font-normal sm:pl-6">{h}</th>)}</tr></thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month} className="border-t" style={{ borderColor: "var(--d-line)", color: "var(--d-ink-2)" }}>
                    <th scope="row" className="whitespace-nowrap py-2.5 font-medium" style={{ color: "#fff" }}>{monthName(m.month)}</th>
                    {[tax(m.bought), m.bought.claim, tax(m.reverse), tax(m.sold)].map((n, i) => <td key={i} className={cell}>{amountText(n, "INR")}</td>)}
                    <td className={cell}>{m.open || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Nothing is entered for this year yet.</Empty>}
      </Card>
      <Card title={`Something is missing (${gaps.length})`} hint="What an audit would ask for. Open one to add it.">
        <Entries list={gaps} bills={f.bills} app={app} today={today} empty="Every transaction of this year is complete." />
      </Card>
      {app ? null : (
        <Card title="Close a period" hint="After a GST return or the year's accounts are filed, close everything up to that day. Payments dated in it can't be added or changed until you open it again, and both are noted.">
          <ClosePeriod lockedTo={f.lockedTo} label={f.lockedTo ? `Closed up to ${shortDate(f.lockedTo)}.` : "Nothing is closed."} today={today} />
        </Card>
      )}
    </div>
  );
}
