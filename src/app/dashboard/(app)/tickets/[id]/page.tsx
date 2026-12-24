import Link from "next/link";
import { Card, Empty } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketActivity, TicketView } from "@/components/dashboard/tickets/client";
import { ticketNumber } from "@/lib/plans/tickets";

export const dynamic = "force-dynamic";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PlansPage section="Tickets" title={ticketNumber(id)} intro="Changes are saved as you make them and listed in the history.">
      {(plans) => {
        const t = plans.issues.find((x) => x.id.toLowerCase() === id.toLowerCase());
        const all = <Link href="/dashboard/tickets" className="shrink-0 text-sm underline underline-offset-2">All tickets</Link>;
        if (!t) return <><Empty>There is no ticket with that number.</Empty>{all}</>;
        const app = t.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === t.app)?.name ?? t.app);
        return (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_380px]">
            <Card title={t.title} hint={app} right={all}><TicketView key={t.id} ticket={t} appName={app} /></Card>
            <Card title="Comments and history"><TicketActivity key={t.id} ticket={t} /></Card>
          </div>
        );
      }}
    </PlansPage>
  );
}
