import Link from "next/link";
import { DevMarkdown } from "@/components/dashboard/DevMarkdown";
import { Card, Empty } from "@/components/dashboard/parts";
import { DocumentEditor } from "@/components/dashboard/plans/client";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { dashboardConfig } from "@/lib/dashboard/config";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PlansPage title="Documents." intro="Edits are saved here only, and earlier versions are kept.">
      {(plans) => {
        const d = plans.documents.find((x) => x.id === id);
        if (!d) return <Empty>That document isn&apos;t here.</Empty>;
        return (
          <Card title={d.title} right={<Link href="/dashboard/plans/documents" className="shrink-0 text-sm underline underline-offset-2">All documents</Link>}>
            <DocumentEditor key={d.id} d={d}>
              <DevMarkdown markdown={d.markdown} base={dashboardConfig.origin()} openSections={3} />
            </DocumentEditor>
          </Card>
        );
      }}
    </PlansPage>
  );
}
