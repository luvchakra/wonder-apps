import type { Metadata } from "next";
import { Card, Empty } from "@/components/dashboard/parts";
import { FirmRow } from "@/components/dashboard/plans/client";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { byOrder } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Shortlist" };
export const dynamic = "force-dynamic";

export default function ShortlistPage() {
  return (
    <PlansPage title="Shortlist." intro="Firms that could be first customers. Mark who to keep. Research only: nobody is contacted from here.">
      {(plans) => {
        const firms = byOrder(plans.firms);
        const kept = firms.filter((f) => f.mark === "keep").length;
        const left = firms.filter((f) => f.mark === "skip").length;
        return (
          <Card title={`${firms.length} firms`} hint={`${kept} kept, ${left} left out, ${firms.length - kept - left} not reviewed.`}>
            {firms.length ? <ul>{firms.map((f) => <FirmRow key={f.id} f={f} />)}</ul> : <Empty>No firms loaded.</Empty>}
          </Card>
        );
      }}
    </PlansPage>
  );
}
