import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppGlance } from "@/components/dashboard/AppGlance";
import { AppHeader, AppView } from "@/components/dashboard/AppView";
import { NeedsYou, NeedsYouWaiting, type Need } from "@/components/dashboard/NeedsYou";
import { PageHead } from "@/components/dashboard/PageHead";
import { Fold } from "@/components/dashboard/parts";
import { RangeTabs } from "@/components/dashboard/RangeTabs";
import { RefreshButton } from "@/components/dashboard/RefreshButton";
import { dashProducts, siteProduct } from "@/lib/dashboard/products";
import { loadOne, parseRange } from "@/lib/dashboard/load";
import { APP_TABS, appTab } from "@/lib/dashboard/menu";
import { attention } from "@/lib/dashboard/portfolio";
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
  return { title: appTab(slug)?.name ?? [siteProduct, ...(await dashProducts().catch(() => []))].find((s) => s.slug === slug)?.name ?? "App" };
}

export default async function AppPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ range?: string }> }) {
  await requireSession();
  const { slug } = await params;
  const sp = await searchParams;
  const tab = APP_TABS.find((t) => t.slug === slug);
  const control = (numbers?: Need[] | null) =>
    tab ? (
      <>
        <Suspense fallback={<NeedsYouWaiting />}><NeedsYou tab={tab} numbers={numbers} /></Suspense>
        <Suspense fallback={null}><AppGlance tab={tab} /></Suspense>
      </>
    ) : null;
  const startup = [siteProduct, ...(await dashProducts())].find((s) => s.slug === slug);
  if (!startup || !appBySlug(slug)) {
    if (!tab) notFound();
    return (
      <div className="grid grid-cols-1 gap-6">
        <PageHead title={tab.name} />
        {control()}
        <p className="text-sm" style={{ color: "var(--d-ink-3)" }}>Its user numbers aren&apos;t connected to the portal yet.</p>
      </div>
    );
  }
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
        </div>
        {control(null)}
        <RangeTabs base={`/dashboard/${slug}`} current={key} stamp={windowLabel(w)} />
        <NoStoredData state={data.d.state === "ok" ? "empty" : data.d.state} error={data.d.error} />
      </div>
    );
  const snap = data.snap;
  const needs = attention({ [slug]: snap }).map((t, i) => ({ key: `${i}`, title: t.detail ? `${t.title}: ${t.detail}` : t.title, href: `/dashboard/${slug}?range=${key}#numbers` }));
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <AppHeader app={data.app} name={startup.name} snap={snap} tagline={startup.oneLiner ?? ""} />
        <RefreshButton />
      </div>
      {control(needs)}
      <RangeTabs base={`/dashboard/${slug}`} current={key} stamp={`${windowLabel(w)} · as of ${asOfLabel(snap.fetchedAt, w.tz)}`} />
      <div id="numbers" className="contents" />
      <StaleNotice name={startup.name} snap={snap} tz={w.tz} />
      {data.app.source === "site" ? <ToolUses w={w} /> : null}
      <AppView app={data.app} snap={snap} w={w} />
      <section className="dash-card px-5 sm:px-6" aria-label="History"><Fold title="Headline numbers over time" value="Day by day"><AppHistory h={history} app={data.app} color={appColor(slug)} /></Fold></section>
    </div>
  );
}
