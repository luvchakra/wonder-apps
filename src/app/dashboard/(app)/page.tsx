import { Suspense } from "react";
import type { Metadata } from "next";
import { AppsTable } from "@/components/dashboard/AppsTable";
import { ToolsCard } from "@/components/dashboard/ToolsCard";
import { TimeChart } from "@/components/dashboard/charts";
import { NeedsYou, NeedsYouWaiting } from "@/components/dashboard/NeedsYou";
import { PageHead } from "@/components/dashboard/PageHead";
import { RefreshButton } from "@/components/dashboard/RefreshButton";
import { Card, Empty, Fold } from "@/components/dashboard/parts";
import { RangeTabs } from "@/components/dashboard/RangeTabs";
import { SkillUpFold } from "@/components/dashboard/SkillUpFold";
import { dashProducts, namesOf } from "@/lib/dashboard/products";
import { appColor } from "@/lib/dashboard/colors";
import { loadStored, parseRange } from "@/lib/dashboard/load";
import { asOfLabel, NoStoredData, StaleNotice } from "@/components/dashboard/StoreNotice";
import { PortfolioHistory } from "@/components/dashboard/History";
import { readStatHistory } from "@/lib/dashboard/store";
import { attention, rollup, type Rollup } from "@/lib/dashboard/portfolio";
import type { AppSnapshot } from "@/lib/dashboard/types";
import { readPlansOnce } from "@/lib/plans/store";
import { readReleasesOnce } from "@/lib/releases/store";
import { requireSession } from "@/lib/dashboard/session";
import { apps, reported } from "@/lib/dashboard/registry";
import { windowLabel } from "@/lib/dashboard/window";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const greeting = (tz: string) => {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : "Good evening";
};

export default async function Overview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const { key } = parseRange(sp.range);
  const [stored, products, history, plans, releases] = await Promise.all([loadStored(key), dashProducts(), readStatHistory(), readPlansOnce(), readReleasesOnce()]);
  const { snaps, w } = stored;
  const names = namesOf(products);
  const nameOf = (slug: string) => names[slug] ?? slug;
  const ok = stored.state === "ok";
  const needs = ok ? attention(snaps).map((t, i) => ({ key: `${i}`, tag: nameOf(t.slug), title: t.detail ? `${t.title}: ${t.detail}` : t.title, href: `/dashboard/${t.slug}?range=${key}` })) : null;
  const asOf = asOfLabel(stored.asOf, w.tz);
  const top = (
    <>
      <PageHead title={`${greeting(w.tz)}.`}><RefreshButton /></PageHead>
      <Suspense fallback={<NeedsYouWaiting />}><NeedsYou numbers={needs} /></Suspense>
      <RangeTabs base="/dashboard" current={key} stamp={ok ? `as of ${asOf}` : windowLabel(w)} />
    </>
  );
  const tableOf = (s: Record<string, AppSnapshot>, r: Rollup | null) => <AppsTable snaps={s} roll={r} plans={plans} releases={releases} range={key} />;
  if (stored.state !== "ok") return <div className="grid grid-cols-1 gap-6">{top}{tableOf({}, null)}<NoStoredData state={stored.state} error={stored.error} /></div>;
  const roll = rollup(snaps, w);

  return (
    <div className="grid grid-cols-1 gap-6">
      {top}
      {reported.map((a) => (snaps[a.slug] ? <StaleNotice key={a.slug} name={nameOf(a.slug)} snap={snaps[a.slug]} tz={w.tz} /> : null))}

      <ToolsCard snap={snaps.wonderapps} range={key} />

      {tableOf(snaps, roll)}

      <section aria-label="Trends" className="dash-card px-5 sm:px-6">
        <Fold title="Trends" value="Signups, people and active people by day">
          <div className="grid grid-cols-1 gap-4">
            <Card title="New signups per day, by product">
              {roll.signups.series.length ? (
                <TimeChart
                  days={roll.signups.days}
                  series={roll.signups.series.map((s) => ({ name: nameOf(s.slug), color: s.color, values: s.values }))}
                  format="int"
                  kind="bars"
                  stacked
                  label="portfolio-signups"
                  height={240}
                />
              ) : (
                <Empty>Connect a product to see signups here.</Empty>
              )}
            </Card>
            <PortfolioHistory h={history} apps={apps.map((a) => ({ slug: a.slug, name: nameOf(a.slug), color: appColor(a.slug) }))} />
          </div>
        </Fold>
      </section>

      <SkillUpFold snap={snaps.wonderworks} w={w} range={key} />
    </div>
  );
}
