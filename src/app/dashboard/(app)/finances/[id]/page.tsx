import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Fold } from "@/components/dashboard/parts";
import { EntryForm } from "@/components/dashboard/finances/client";
import { address, Problem, shortDate } from "@/components/dashboard/finances/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { dashboardConfig } from "@/lib/dashboard/config";
import { appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { zonedDate } from "@/lib/dashboard/window";
import { blank, number, STATES, type AppId, type EntryData } from "@/lib/finances/schema";
import { readFinances, readHistory } from "@/lib/finances/store";
import { changes } from "@/lib/finances/sums";

export const metadata: Metadata = { title: "Finances" };
export const dynamic = "force-dynamic";

/** One transaction or expected cost: /dashboard/finances/12, or /new to add one. */
export default async function EntryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSession();
  const { id } = await params;
  const q = await searchParams;
  if (id !== "new" && !/^[1-9]\d{0,6}$/.test(id)) notFound();
  const app = appTab(q.app)?.plan as AppId | undefined;
  const back = <Link href={address("", { app })} className="text-sm underline underline-offset-4" style={{ color: "var(--d-ink-2)" }}>Back to Finances</Link>;
  const f = await readFinances();
  if (f.state !== "ok") return <div className="grid grid-cols-1 gap-6"><PageHead above={back} title="Finances" /><Problem state={f.state} /></div>;
  const today = zonedDate(new Date(), dashboardConfig.timeZone());
  const parties = [...new Set(f.entries.map((e) => e.party))].sort();

  if (id === "new") {
    const dir = q.dir === "in" ? "in" : "out";
    const state = q.state === "planned" ? "planned" : "paid";
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHead above={back} title={dir === "in" ? "Add money received" : state === "planned" ? "Add an upcoming cost" : "Add a payment"} />
        <Card title="Details"><EntryForm start={blank(app ?? "hub", dir, state, today)} bills={[]} parties={parties} today={today} app={app} /></Card>
      </div>
    );
  }
  const e = f.entries.find((x) => x.no === Number(id));
  if (!e) notFound();
  const history = await readHistory(e.id);
  const closed = e.state !== "planned" && !!f.lockedTo && e.date <= f.lockedTo;
  const { id: uuid, no, version } = e;
  const data = Object.fromEntries(Object.keys(blank("hub", "out", "paid", today)).map((k) => [k, e[k as keyof EntryData]])) as EntryData;
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead above={back} title={e.title} note={`${number(no)} · ${STATES[e.state]} · ${shortDate(e.date)}${closed ? " · in a closed period, so it can't be changed" : ""}`} />
      <Card title="Details"><EntryForm start={data} saved={{ id: uuid, no, version }} fixed={closed || e.state === "cancelled"} bills={f.bills.filter((b) => b.entry === uuid)} parties={parties} today={today} app={app} /></Card>
      <section className="dash-card px-5">
        <Fold title="Every change" value={history ? String(history.changes.length) : "Couldn't be read"}>
          <ul className="grid gap-3 text-sm">
            {history?.changes.map((r, i, all) => (
              <li key={r.version}>
                <span className="block break-words" style={{ color: "var(--d-ink-2)" }}>{changes(all[i - 1]?.data, r.data)}</span>
                <span className="text-xs" style={{ color: "var(--d-ink-3)" }}>{new Date(r.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: dashboardConfig.timeZone() })} · {r.actor}</span>
              </li>
            ))}
          </ul>
        </Fold>
      </section>
    </div>
  );
}
