import type { Metadata } from "next";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketBoard } from "@/components/dashboard/tickets/board";
import { appTab } from "@/lib/dashboard/menu";
import { byOrder } from "@/lib/plans/items";
import { forList } from "@/lib/plans/tickets";

export const metadata: Metadata = { title: "Ticket board" };
export const dynamic = "force-dynamic";

export default async function TicketBoardPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  const tab = appTab((await searchParams).app);
  return (
    <PlansPage title="Board">
      {(plans) => <TicketBoard key={tab?.key} tickets={forList(plans.issues)} apps={byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name }))} only={tab?.plan} />}
    </PlansPage>
  );
}
