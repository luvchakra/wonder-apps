import type { Metadata } from "next";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketBoard } from "@/components/dashboard/tickets/board";
import { byOrder } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Ticket board" };
export const dynamic = "force-dynamic";

export default function TicketBoardPage() {
  return (
    <PlansPage section="Tickets" title="Kanban board." intro="Drag a card to another column, or use Move to on the card. Each move is saved in the ticket's history.">
      {(plans) => <TicketBoard tickets={plans.issues} apps={byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }))} />}
    </PlansPage>
  );
}
