import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { AddTask, Backlog, DecisionForm } from "@/components/dashboard/plans/client";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { byOrder, toItems } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Backlog" };
export const dynamic = "force-dynamic";

export default function BacklogPage() {
  return (
    <PlansPage title="Backlog">
      {(plans) => {
        const apps = byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }));
        const decisions = byOrder(plans.decisions.filter((d) => !d.focus));
        return (
          <>
            <Card title="Kept for later"><Backlog items={toItems(plans)} apps={apps} /></Card>
            <Card title="Add a task"><AddTask apps={apps} /></Card>
            {decisions.length ? <Card title="Decisions that can wait">{decisions.map((d) => <DecisionForm key={d.id} d={d} />)}</Card> : null}
          </>
        );
      }}
    </PlansPage>
  );
}
