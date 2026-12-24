import { Card } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { NewTicketForm, TicketList } from "@/components/dashboard/tickets/client";
import { byOrder } from "@/lib/plans/items";
import { sortTickets } from "@/lib/plans/tickets";

export const dynamic = "force-dynamic";

export default function TicketsPage() {
  return (
    <PlansPage section="Tickets" title="Tickets." intro="Every bug and feature request across the apps, each with its own number to refer to.">
      {(plans) => {
        const apps = byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }));
        return (
          <>
            <NewTicketForm apps={apps} />
            <Card title="All tickets"><TicketList tickets={sortTickets(plans.issues)} apps={apps} /></Card>
          </>
        );
      }}
    </PlansPage>
  );
}
