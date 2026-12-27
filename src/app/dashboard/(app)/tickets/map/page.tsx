import type { Metadata } from "next";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketMap } from "@/components/dashboard/tickets/map";

export const metadata: Metadata = { title: "Blockers" };
export const dynamic = "force-dynamic";

export default function TicketMapPage() {
  return (
    <PlansPage title="Blockers">
      {(plans) => <TicketMap tickets={plans.issues} />}
    </PlansPage>
  );
}
