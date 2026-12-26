import type { Metadata } from "next";
import { Card, Empty } from "@/components/dashboard/parts";
import { DecisionForm, GoLiveFacts, ItemRow } from "@/components/dashboard/plans/client";
import { GoLiveChart } from "@/components/dashboard/plans/GoLiveChart";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { forChart } from "@/lib/plans/chart";
import { byOrder, toItems } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Go live" };
export const dynamic = "force-dynamic";

export default function GoLivePage() {
  return (
    <PlansPage title="Go live." intro="When each app is safe for real people, when it can charge, and what has to happen first.">
      {(plans) => {
        const items = toItems(plans).filter((i) => i.focus === "live");
        const decisions = byOrder(plans.decisions.filter((d) => d.focus === "live"));
        const shared = items.filter((i) => i.app === "hub");
        return (
          <>
            <Card title="Timeline" hint="One line per app: open it for its milestones, and open a milestone for what belongs to it. Drag a bar to move it, or its ends to make it longer or shorter. Click it to rename it, set exact dates or link it. Ctrl+Z undoes a change and Ctrl+Y brings it back. On a phone, tap a bar first, then drag it.">
              <GoLiveChart plans={forChart(plans)} today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })} />
            </Card>
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
              <Card title="Shared by every app">{shared.length ? <ul>{shared.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul> : <Empty>Nothing open here.</Empty>}</Card>
              <Card title="Decisions that hold up go-live">{decisions.length ? decisions.map((d) => <DecisionForm key={d.id} d={d} />) : <Empty>Nothing waiting for you.</Empty>}</Card>
            </div>
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
              {byOrder(plans.businesses).filter((b) => b.id !== "hub").map((b) => {
                const own = items.filter((i) => i.app === b.id);
                return (
                  <Card key={b.id} title={b.name}>
                    <GoLiveFacts b={b} />
                    {own.length ? <ul className="mt-4 border-t" style={{ borderColor: "var(--d-line)" }}>{own.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul> : null}
                  </Card>
                );
              })}
            </div>
          </>
        );
      }}
    </PlansPage>
  );
}
