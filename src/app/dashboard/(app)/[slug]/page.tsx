import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppHeader, AppView } from "@/components/dashboard/AppView";
import { RangeTabs } from "@/components/dashboard/RangeTabs";
import { RefreshButton } from "@/components/dashboard/RefreshButton";
import { dashProducts, siteProduct } from "@/lib/dashboard/products";
import { loadOne, parseRange } from "@/lib/dashboard/load";
import { appBySlug } from "@/lib/dashboard/registry";
import { requireSession } from "@/lib/dashboard/session";
import { windowLabel } from "@/lib/dashboard/window";
import { asOfLabel, NoStoredData, StaleNotice } from "@/components/dashboard/StoreNotice";
import { ToolUses } from "@/components/dashboard/ToolUses";
import { AppHistory } from "@/components/dashboard/History";
import { appColor } from "@/lib/dashboard/colors";
import { readStatHistory } from "@/lib/dashboard/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: [siteProduct, ...(await dashProducts().catch(() => []))].find((s) => s.slug === slug)?.name ?? "App" };
}

export default async function AppPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ range?: string }> }) {
  await requireSession();
  const { slug } = await params;
  const sp = await searchParams;
  const startup = [siteProduct, ...(await dashProducts())].find((s) => s.slug === slug);
  if (!startup || !appBySlug(slug)) notFound();
  const { key } = parseRange(sp.range);
  const [data, history] = await Promise.all([loadOne(slug, key), readStatHistory()]);
  if (!data) notFound();
  const w = data.snap?.w ?? data.d.w;
  if (!data.snap)
    return (
      <div className="grid grid-cols-1 gap-6">
        <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
          <h1 className="text-2xl font-semibold tracking-tight">{startup.name}</h1>
          <RefreshButton />
          <RangeTabs base={`/dashboard/${slug}`} current={key} stamp={windowLabel(w)} />
        </div>
        <NoStoredData state={data.d.state === "ok" ? "empty" : data.d.state} error={data.d.error} />
      </div>
    );
  const snap = data.snap;
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <AppHeader app={data.app} name={startup.name} snap={snap} tagline={startup.oneLiner ?? ""} />
        <RefreshButton />
        <RangeTabs base={`/dashboard/${slug}`} current={key} stamp={`${windowLabel(w)} · as of ${asOfLabel(snap.fetchedAt, w.tz)}`} />
      </div>
      <StaleNotice name={startup.name} snap={snap} tz={w.tz} />
      {data.app.source === "site" ? <ToolUses w={w} /> : null}
      <AppView app={data.app} snap={snap} w={w} />
      <AppHistory h={history} app={data.app} color={appColor(slug)} />
    </div>
  );
}
