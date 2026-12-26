import type { Metadata } from "next";
import { MarketingPage } from "@/components/dashboard/marketing/page";
import { requireSession } from "@/lib/dashboard/session";

export const metadata: Metadata = { title: "Marketing" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSession();
  return <MarketingPage view="overview" searchParams={searchParams} />;
}
