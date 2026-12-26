import { Empty } from "@/components/dashboard/parts";
import { PlanTabs } from "@/components/dashboard/plans/client";
import Link from "next/link";
import { ComingNext, Fold, GroupList, WhenRead } from "@/components/dashboard/releases/parts";
import { dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { APPS, groups, isApp, type AppId } from "@/lib/releases/model";
import { readReleasesOnce } from "@/lib/releases/store";

export const dynamic = "force-dynamic";

/** The rest are one tap away. */
const SHOWN = 8;

export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  await requireSession();
  const { app } = await searchParams;
  const only = typeof app === "string" && isApp(app) ? app : null;
  const read = await readReleasesOnce();
  const timeZone = dashboardConfig.timeZone();
  const shown = read.changes.filter((c) => !only || c.app === only);
  const list = groups(shown);
  const coming = shown.filter((c) => c.state === "proposed");
  const chip = (id: AppId | null, label: string) => (
    <Link key={label} href={id ? `?app=${id}` : "?"} scroll={false} aria-current={id === only ? "true" : undefined} className="inline-flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm" style={{ borderColor: id === only ? "#fff" : "rgba(255,255,255,0.2)", color: id === only ? "#fff" : "var(--d-ink-2)" }}>{label}</Link>
  );
  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="dash-rise">
        <p className="dash-eyebrow">Tickets</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Change requests.</h1>
      </header>
      <PlanTabs section="Tickets" />
      <WhenRead read={read}>
        <nav aria-label="Filter by app" className="flex gap-2 overflow-x-auto">{chip(null, "All apps")}{(Object.keys(APPS) as AppId[]).map((id) => chip(id, APPS[id]))}</nav>
        <section aria-label="Change requests" className="dash-card px-5 py-2 sm:px-6">
          {list.length ? <GroupList groups={list.slice(0, SHOWN)} timeZone={timeZone} showApp={!only} /> : <Empty>The first release through the pipeline will appear here.</Empty>}
          {list.length > SHOWN ? <Fold title="Earlier" value={list.length - SHOWN}><GroupList groups={list.slice(SHOWN)} timeZone={timeZone} showApp={!only} /></Fold> : null}
          {coming.length ? <Fold title="Coming next" value={coming.length}><ComingNext changes={coming} showApp={!only} /></Fold> : null}
        </section>
      </WhenRead>
    </div>
  );
}
