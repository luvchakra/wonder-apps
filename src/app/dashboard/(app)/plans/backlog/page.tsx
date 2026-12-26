import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { AddTask, Backlog, DecisionForm, ImportForm } from "@/components/dashboard/plans/client";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { byOrder, toItems } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Backlog" };
export const dynamic = "force-dynamic";

export default function BacklogPage() {
  return (
    <PlansPage title="Backlog." intro="Everything that can wait. Change where an item is shown to bring it up front.">
      {(plans) => {
        const apps = byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }));
        const decisions = byOrder(plans.decisions.filter((d) => !d.focus));
        return (
          <>
            <Card title="Kept for later"><Backlog items={toItems(plans)} apps={apps} /></Card>
            <Card title="Add a task"><AddTask apps={apps} /></Card>
            {decisions.length ? <Card title="Decisions that can wait">{decisions.map((d) => <DecisionForm key={d.id} d={d} />)}</Card> : null}
            <Card title="Load a newer plans file" hint="Adds what is missing and updates records nobody has edited here. Anything you changed on these pages is left alone."><ImportForm /></Card>
          </>
        );
      }}
    </PlansPage>
  );
}
