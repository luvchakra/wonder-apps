import type { Metadata } from "next";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketMap } from "@/components/dashboard/tickets/map";

export const metadata: Metadata = { title: "What blocks what" };
export const dynamic = "force-dynamic";

export default function TicketMapPage() {
  return (
    <PlansPage section="Tickets" title="What blocks what." intro="Which open tickets hold others up, and what to clear first.">
      {(plans) => <TicketMap tickets={plans.issues} />}
    </PlansPage>
  );
}
