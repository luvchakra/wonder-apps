import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketMap } from "@/components/dashboard/tickets/map";
import { byOrder } from "@/lib/plans/items";

export const dynamic = "force-dynamic";

export default function TicketMapPage() {
  return (
    <PlansPage section="Tickets" title="What blocks what." intro="Which open tickets hold others up, and where each app stands.">
      {(plans) => <TicketMap tickets={plans.issues} apps={byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }))} />}
    </PlansPage>
  );
}
