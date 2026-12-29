import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChatLink } from "@/components/dashboard/ChatLink";
import { Card } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketComments, TicketHistory, TicketLinks, TicketView } from "@/components/dashboard/tickets/client";
import { ticketChat } from "@/lib/dashboard/chat-links";
import { ticketPrompt } from "@/lib/plans/ticket-prompt";
import { commentsOf, ticketNumber } from "@/lib/plans/tickets";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: ticketNumber((await params).id) };
}

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PlansPage title={ticketNumber(id)}>
      {(plans) => {
        const t = plans.issues.find((x) => x.id.toLowerCase() === id.toLowerCase());
        const all = <Link href={`/dashboard/tickets?app=${t?.app ?? ""}`} className="shrink-0 text-sm underline underline-offset-2">All tickets</Link>;
        if (!t) notFound();
        const app = t.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === t.app)?.name ?? t.app);
        return (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_380px]">
            <Card title={t.title} hint={app} right={all}>{t.status === "done" ? null : <ChatLink href={ticketChat(t, plans.businesses)} about={ticketNumber(t.id)} />}<TicketView key={t.id} ticket={t} prompt={ticketPrompt(t, app, plans.issues)} /></Card>
            <div className="grid grid-cols-1 gap-6">
              <Card title="Links"><TicketLinks key={t.id} ticket={t} tickets={plans.issues} /></Card>
              <Card title={`Comments (${commentsOf(t).length})`}><TicketComments key={t.id} ticket={t} /></Card>
              <Card title="Audit history" hint="Who changed what, and when"><TicketHistory ticket={t} /></Card>
            </div>
          </div>
        );
      }}
    </PlansPage>
  );
}
