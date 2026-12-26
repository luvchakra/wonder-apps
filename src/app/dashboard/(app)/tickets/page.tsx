import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { NewTicketForm, TicketList } from "@/components/dashboard/tickets/client";
import { TicketSummary } from "@/components/dashboard/tickets/summary";
import { byOrder } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Tickets" };
export const dynamic = "force-dynamic";

export default function TicketsPage() {
  return (
    <PlansPage section="Tickets" title="Tickets." intro="Every bug and feature request across the apps, each with its own number to refer to.">
      {(plans) => {
        const apps = byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }));
        return (
          <>
            <TicketSummary tickets={plans.issues} apps={apps} />
            <NewTicketForm apps={apps} />
            <div id="list" className="min-w-0 scroll-mt-6"><Card title="All tickets"><TicketList tickets={plans.issues} apps={apps} /></Card></div>
          </>
        );
      }}
    </PlansPage>
  );
}
