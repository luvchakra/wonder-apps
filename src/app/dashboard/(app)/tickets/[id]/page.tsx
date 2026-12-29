import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChatLink } from "@/components/dashboard/ChatLink";
import { Card } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { TicketComments, TicketHistory, TicketLinks, TicketView } from "@/components/dashboard/tickets/client";
import { ticketChat } from "@/lib/dashboard/chat-links";
import { requireSession } from "@/lib/dashboard/session";
import { readMessage } from "@/lib/plans/customer";
import { ticketPrompt } from "@/lib/plans/ticket-prompt";
import { commentsOf, isCustomer, ticketNumber } from "@/lib/plans/tickets";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: ticketNumber((await params).id) };
}

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSession();
  const message = await readMessage(id.toLowerCase());
  return (
    <PlansPage title={ticketNumber(id)}>
      {(plans) => {
        const t = plans.issues.find((x) => x.id.toLowerCase() === id.toLowerCase());
        const all = <Link href={`/dashboard/tickets?app=${t?.app ?? ""}`} className="shrink-0 text-sm underline underline-offset-2">All tickets</Link>;
        if (!t) notFound();
        const app = t.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === t.app)?.name ?? t.app);
        return (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_380px]">
            <Card title={t.title} hint={app} right={all}>
              {t.status === "done" ? null : <ChatLink href={ticketChat(t, plans.businesses)} about={ticketNumber(t.id)} />}
              {t.customer ? (
                <section aria-label="What the customer wrote" className="mb-5 rounded-2xl p-4 text-sm" style={{ background: "var(--d-card-2)" }}>
                  <h3 className="font-medium" style={{ color: "#fff" }}>What the customer wrote</h3>
                  <p className="mt-2 max-h-96 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ color: "var(--d-ink-2)" }}>
                    {message ? (message.text ?? "Removed: the person asked for that, or it was older than 12 months.") : "The message couldn't be read. Reload in a minute."}
                  </p>
                  {message?.link ? <a href={message.link} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block underline underline-offset-2">Open it in {app} to answer</a> : null}
                </section>
              ) : null}
              <TicketView key={t.id} ticket={t} prompt={ticketPrompt(t, app, plans.issues, isCustomer(t) ? message?.text : undefined)} /></Card>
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
