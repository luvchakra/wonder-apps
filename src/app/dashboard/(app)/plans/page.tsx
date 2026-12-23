import { Card, Empty } from "@/components/dashboard/parts";
import { DecisionForm, GoLiveFacts, ItemRow } from "@/components/dashboard/plans/client";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { byOrder, toItems } from "@/lib/plans/items";

export const dynamic = "force-dynamic";

export default function GoLivePage() {
  return (
    <PlansPage title="Go live." intro="When each app is safe for real people, when it can charge, and what has to happen first.">
      {(plans) => {
        const items = toItems(plans).filter((i) => i.focus === "live");
        const decisions = byOrder(plans.decisions.filter((d) => d.focus === "live"));
        const shared = items.filter((i) => i.app === "hub");
        return (
          <>
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
              <Card title="Shared by every app">{shared.length ? <ul>{shared.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul> : <Empty>Nothing open here.</Empty>}</Card>
              <Card title="Decisions that hold up go-live">{decisions.length ? decisions.map((d) => <DecisionForm key={d.id} d={d} />) : <Empty>Nothing waiting for you.</Empty>}</Card>
            </div>
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
              {byOrder(plans.businesses).filter((b) => b.id !== "hub").map((b) => {
                const own = items.filter((i) => i.app === b.id);
                return (
                  <Card key={b.id} title={b.name}>
                    <GoLiveFacts b={b} />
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
