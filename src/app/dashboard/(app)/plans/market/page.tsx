import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { DecisionForm, DraftForm, ItemRow, MarketFacts, PriceForm } from "@/components/dashboard/plans/client";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { byOrder, toItems } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Go to market" };
export const dynamic = "force-dynamic";

export default function MarketPage() {
  return (
    <PlansPage title="Go to market." intro="One buyer, one offer and one first step per app, plus the messages to approve and the prices to set.">
      {(plans) => {
        const items = toItems(plans).filter((i) => i.focus === "market");
        const shared = items.filter((i) => i.app === "hub");
        const decisions = byOrder(plans.decisions.filter((d) => d.focus === "market"));
        return (
          <>
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[3fr_2fr]">
              <Card title="Messages" hint="Change the words or approve them as they are. Approving records your yes; this page never sends anything.">
                {byOrder(plans.drafts).map((d) => <DraftForm key={d.id} d={d} />)}
              </Card>
              <Card title="First-year prices" hint="Set these when you're ready: change the amount or the terms, then approve. It doesn't change a price in any app.">
                {byOrder(plans.prices).map((p) => <PriceForm key={p.id} p={p} />)}
              </Card>
            </div>
            {shared.length || decisions.length ? (
              <Card title="Shared by every app">
                <ul>{shared.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul>
                {decisions.map((d) => <DecisionForm key={d.id} d={d} />)}
              </Card>
            ) : null}
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
              {byOrder(plans.businesses).filter((b) => b.id !== "hub").map((b) => {
                const own = items.filter((i) => i.app === b.id);
                return (
                  <Card key={b.id} title={b.name}>
                    <MarketFacts b={b} />
                    {own.length ? <ul className="mt-4 border-t" style={{ borderColor: "var(--d-line)" }}>{own.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul> : null}
                  </Card>
                );
              })}
            </div>
          </>
        );
      }}
    </PlansPage>
  );
}
