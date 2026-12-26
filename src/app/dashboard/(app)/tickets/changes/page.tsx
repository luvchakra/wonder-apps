import { Card, Empty } from "@/components/dashboard/parts";
import { PlanTabs } from "@/components/dashboard/plans/client";
import Link from "next/link";
import { ComingNext, GroupList, WhenRead } from "@/components/dashboard/releases/parts";
import { dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { APPS, groups, isApp, type AppId } from "@/lib/releases/model";
import { readReleasesOnce } from "@/lib/releases/store";

export const dynamic = "force-dynamic";

export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  await requireSession();
  const { app } = await searchParams;
  const only = typeof app === "string" && isApp(app) ? app : null;
  const read = await readReleasesOnce();
  const timeZone = dashboardConfig.timeZone();
  const shown = read.changes.filter((c) => !only || c.app === only);
  const list = groups(shown);
  const chip = (id: AppId | null, label: string) => (
    <Link key={label} href={id ? `?app=${id}` : "?"} scroll={false} aria-current={id === only ? "true" : undefined} className="inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm" style={{ borderColor: id === only ? "#fff" : "rgba(255,255,255,0.2)", color: id === only ? "#fff" : "var(--d-ink-2)" }}>{label}</Link>
  );
  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="dash-rise">
        <p className="dash-eyebrow">Tickets</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Change requests.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>One a day for each app, with every release of that day, its tickets, its test results and who approved it. A release that needs your answer has one of its own.</p>
      </header>
      <PlanTabs section="Tickets" />
      <WhenRead read={read}>
        <nav aria-label="Filter by app" className="flex flex-wrap gap-2">{chip(null, "All apps")}{(Object.keys(APPS) as AppId[]).map((id) => chip(id, APPS[id]))}</nav>
        <Card title={only ? APPS[only] : "All apps"}>
          {list.length ? <GroupList groups={list} timeZone={timeZone} showApp={!only} /> : <Empty>The first release through the pipeline will appear here.</Empty>}
        </Card>
        {shown.some((c) => c.state === "proposed") ? <Card title="Not accepted yet" hint="These have no change request. Each joins the day's once it is accepted."><ComingNext changes={shown.filter((c) => c.state === "proposed")} timeZone={timeZone} showApp={!only} /></Card> : null}
      </WhenRead>
    </div>
  );
}
