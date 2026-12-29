import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { NewTicketForm } from "@/components/dashboard/tickets/client";
import { TicketList } from "@/components/dashboard/tickets/list";
import { TicketSummary } from "@/components/dashboard/tickets/summary";
import { appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { readExcerpts } from "@/lib/plans/customer";
import { byOrder } from "@/lib/plans/items";
import { forList } from "@/lib/plans/tickets";

export const metadata: Metadata = { title: "Tickets" };
export const dynamic = "force-dynamic";

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  const tab = appTab((await searchParams).app);
  await requireSession();
  const said = await readExcerpts();
  return (
    <PlansPage title="Tickets">
      {(plans) => {
        const apps = byOrder(plans.businesses).map((b) => ({ id: b.id, name: b.id === "hub" ? "Shared" : b.name, chat: b.chat })).filter((a) => !tab || a.id === tab.plan);
        return (
          <>
            {tab ? null : <TicketSummary tickets={plans.issues} apps={apps} />}
            <NewTicketForm key={`new-${tab?.key}`} apps={apps} />
            <div id="list" className="min-w-0 scroll-mt-6"><Card title={tab ? tab.name : "All tickets"}><TicketList key={tab?.key} said={said} tickets={forList(plans.issues)} apps={apps} only={tab?.plan} lists={plans.lists.filter((l) => !l.removed).sort((a, b) => a.name.localeCompare(b.name))} today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })} /></Card></div>
          </>
        );
      }}
    </PlansPage>
  );
}
