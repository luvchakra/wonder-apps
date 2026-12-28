import type { Metadata } from "next";
import { Fold } from "@/components/dashboard/parts";
import { DecisionForm, DraftForm, ItemRow, PriceForm } from "@/components/dashboard/plans/client";
import { AppPlan } from "@/components/dashboard/plans/AppPlan";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { appTab } from "@/lib/dashboard/menu";
import { byOrder, toItems } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Go to market" };
export const dynamic = "force-dynamic";

const toAnswer = (l: { status: string }[]) => { const n = l.filter((x) => x.status === "pending").length; return n ? `${n} to answer` : "All answered"; };

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  const tab = appTab((await searchParams).app);
  return (
    <PlansPage title={tab ? "Plan" : "Go to market"}>
      {(plans) => {
        if (tab) return <AppPlan plans={plans} tab={tab} />;
        const items = toItems(plans).filter((i) => i.focus === "market");
        const shared = items.filter((i) => i.app === "hub");
        const decisions = byOrder(plans.decisions.filter((d) => d.focus === "market"));
        return (
          <>
            <section className="dash-card px-5 sm:px-6" aria-label="Go to market">
              <Fold title="Messages" value={toAnswer(plans.drafts)}>
                <p className="mb-3 text-xs" style={{ color: "var(--d-ink-3)" }}>Approving records your yes; this page never sends anything.</p>
                {byOrder(plans.drafts).map((d) => <DraftForm key={d.id} d={d} />)}
              </Fold>
              <Fold title="First-year prices" value={toAnswer(plans.prices)}>
                <p className="mb-3 text-xs" style={{ color: "var(--d-ink-3)" }}>Approving doesn&apos;t change a price in any app.</p>
                {byOrder(plans.prices).map((p) => <PriceForm key={p.id} p={p} />)}
              </Fold>
              {shared.length || decisions.length ? (
                <Fold title="Shared by every app" value={shared.length + decisions.length}>
                  <ul>{shared.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul>
                  {decisions.map((d) => <DecisionForm key={d.id} d={d} />)}
                </Fold>
              ) : null}
            </section>
            <p className="text-sm" style={{ color: "var(--d-ink-3)" }}>Each app&apos;s own customers, offer and channels are in its tab, under Plan.</p>
          </>
        );
      }}
    </PlansPage>
  );
}
