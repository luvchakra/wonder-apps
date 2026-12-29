import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MetricBody } from "@/components/dashboard/AppView";
import { TimeChart } from "@/components/dashboard/charts";
import { PageHead } from "@/components/dashboard/PageHead";
import { Card, Empty, Fold, StatTile } from "@/components/dashboard/parts";
import { RangeTabs } from "@/components/dashboard/RangeTabs";
import { asOfLabel, NoStoredData, StaleNotice } from "@/components/dashboard/StoreNotice";
import { appColor } from "@/lib/dashboard/colors";
import { loadOne, parseRange, result } from "@/lib/dashboard/load";
import { dashProducts, siteProduct } from "@/lib/dashboard/products";
import { requireSession } from "@/lib/dashboard/session";
import { historySeries, readStatHistory } from "@/lib/dashboard/store";
import type { StatDef } from "@/lib/dashboard/types";
import { windowLabel } from "@/lib/dashboard/window";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Number" };

/** What is behind one number: what it counts, how it moved day by day, and the totals around it. Never a person: the portal doesn't have them. */
export default async function NumberPage({ params, searchParams }: { params: Promise<{ slug: string; metric: string }>; searchParams: Promise<{ range?: string }> }) {
  await requireSession();
  const { slug, metric } = await params;
  const { key } = parseRange((await searchParams).range);
  const product = [siteProduct, ...(await dashProducts())].find((s) => s.slug === slug);
  if (!product) notFound();
  const [data, history] = await Promise.all([loadOne(slug, key), readStatHistory(key)]);
  const m = data?.app.metrics.find((x): x is StatDef => x.kind === "stat" && x.id === metric);
  if (!data || !m) notFound();
  const w = data.snap?.w ?? data.d.w;
  const snap = data.snap;
  const r = snap ? result(snap, m.id, "stat") : null;
  const values = historySeries(history, slug, m.id);
  const around = data.app.metrics.filter((x) => x.kind !== "stat" && x.section === m.section && snap?.results[x.id]);
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title={m.label} note={m.hint} above={<Link href={`/dashboard/${slug}?range=${key}`} className="inline-flex min-h-9 items-center text-sm underline underline-offset-4" style={{ color: "var(--d-ink-2)" }}>Back to {product.name}</Link>} />
      <RangeTabs base={`/dashboard/${slug}/${m.id}`} current={key} stamp={snap ? `${windowLabel(w)} · as of ${asOfLabel(snap.fetchedAt, w.tz)}` : windowLabel(w)} />
      {snap ? <StaleNotice name={product.name} snap={snap} tz={w.tz} /> : <NoStoredData state={data.d.state === "ok" ? "empty" : data.d.state} error={data.d.error} />}
      {snap ? <StatTile label={m.snapshot ? "Now" : "In these days"} value={r?.value ?? null} prev={r?.prev} format={m.format} good={m.good} snapshot={m.snapshot} asOf={asOfLabel(snap.fetchedAt, w.tz)} color={appColor(slug)} big /> : null}
      <Card title="Day by day" hint={m.snapshot ? "The number as it stood on each day." : `Each point covers the ${w.days} days to that day.`}>
        {values.some((v) => v != null) ? <TimeChart days={history.days} series={[{ name: m.label, color: appColor(slug), values }]} format={m.format} label={`${slug}-${m.id}-history`} /> : <Empty>No day has been recorded yet.</Empty>}
      </Card>
      {snap && around.length ? (
        <section aria-label="More details" className="dash-card px-5 sm:px-6">
          {around.map((x) => <Fold key={x.id} title={x.label}>{x.hint ? <p className="mb-4 max-w-xl text-xs leading-relaxed" style={{ color: "var(--d-ink-3)" }}>{x.hint}</p> : null}<MetricBody m={x} app={data.app} snap={snap} w={w} /></Fold>)}
        </section>
      ) : null}
    </div>
  );
}
