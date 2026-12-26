import { Card, Empty } from "@/components/dashboard/parts";
import { PlanTabs } from "@/components/dashboard/plans/client";
import { ChangeTable, WhenRead } from "@/components/dashboard/releases/parts";
import { dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { readReleasesOnce } from "@/lib/releases/store";

export const dynamic = "force-dynamic";

export default async function ChangesPage() {
  await requireSession();
  const read = await readReleasesOnce();
  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="dash-rise">
        <p className="dash-eyebrow">Tickets</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Change requests.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>One for every change on its way to a live site, with its tickets, its test results and who approved it. The latest 40 for each app are listed.</p>
      </header>
      <PlanTabs section="Tickets" />
      <WhenRead read={read}>
        <Card title="All change requests">
          {read.changes.length ? <ChangeTable changes={read.changes} timeZone={dashboardConfig.timeZone()} showApp /> : <Empty>The first change through the pipeline will appear here.</Empty>}
        </Card>
      </WhenRead>
    </div>
  );
}
