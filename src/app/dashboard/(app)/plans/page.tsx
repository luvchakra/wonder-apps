import type { Metadata } from "next";
import { Card, Empty, Fold } from "@/components/dashboard/parts";
import { AppPlan } from "@/components/dashboard/plans/AppPlan";
import { DecisionForm, ItemRow } from "@/components/dashboard/plans/client";
import { GoLiveChart } from "@/components/dashboard/plans/GoLiveChart";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { appTab } from "@/lib/dashboard/menu";
import { forChart } from "@/lib/plans/chart";
import { byOrder, toItems } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Go live" };
export const dynamic = "force-dynamic";

export default async function GoLivePage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  const tab = appTab((await searchParams).app);
  return (
    <PlansPage title={tab ? "Plan" : "Go live"}>
      {(plans) => {
        if (tab) return <AppPlan key={tab.key} plans={plans} tab={tab} />;
        const items = toItems(plans).filter((i) => i.focus === "live");
        const decisions = byOrder(plans.decisions.filter((d) => d.focus === "live"));
        const shared = items.filter((i) => i.app === "hub");
        return (
          <>
            <Card title="Timeline" hint="One line per app: open it for its milestones, and open a milestone for what belongs to it. Drag a bar to move it, or its ends to make it longer or shorter. Click it to rename it, set exact dates or link it. Ctrl+Z undoes a change and Ctrl+Y brings it back. On a phone, tap a bar first, then drag it.">
              <GoLiveChart plans={forChart(plans)} today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })} />
            </Card>
            <section className="dash-card px-5 sm:px-6" aria-label="Shared work">
              <Fold title="Decisions that hold up go-live" value={decisions.filter((d) => !d.answer).length ? `${decisions.filter((d) => !d.answer).length} to answer` : "None open"}>{decisions.length ? decisions.map((d) => <DecisionForm key={d.id} d={d} />) : <Empty>Nothing waiting for you.</Empty>}</Fold>
              <Fold title="Shared by every app" value={shared.length}>{shared.length ? <ul>{shared.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul> : <Empty>Nothing open here.</Empty>}</Fold>
            </section>
          </>
        );
      }}
    </PlansPage>
  );
}
