import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Info } from "lucide-react";
import { TimeChart } from "@/components/dashboard/charts";
import { NeedsYou, NeedsYouWaiting } from "@/components/dashboard/NeedsYou";
import { PageHead } from "@/components/dashboard/PageHead";
import { RefreshButton } from "@/components/dashboard/RefreshButton";
import { Card, DeltaChip, Empty, Fold, StatTile, StatusPill } from "@/components/dashboard/parts";
import { RangeTabs } from "@/components/dashboard/RangeTabs";
import { dashProducts, namesOf } from "@/lib/dashboard/products";
import { appColor } from "@/lib/dashboard/colors";
import { delta, formatValue } from "@/lib/dashboard/format";
import { loadStored, parseRange, result } from "@/lib/dashboard/load";
import { asOfLabel, NoStoredData, StaleNotice } from "@/components/dashboard/StoreNotice";
import { PortfolioHistory } from "@/components/dashboard/History";
import { readStatHistory } from "@/lib/dashboard/store";
import { attention, headlineStats, rollup } from "@/lib/dashboard/portfolio";
import { requireSession } from "@/lib/dashboard/session";
import { apps, reported } from "@/lib/dashboard/registry";
import { windowLabel } from "@/lib/dashboard/window";

export const metadata: Metadata = { title: "Home" };
export const dynamic = "force-dynamic";

const greeting = (tz: string) => {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : "Good evening";
};

export default async function Overview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const { key } = parseRange(sp.range);
  const [stored, products, history] = await Promise.all([loadStored(key), dashProducts(), readStatHistory()]);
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
  if (stored.state !== "ok") return <div className="grid grid-cols-1 gap-6">{top}<NoStoredData state={stored.state} error={stored.error} /></div>;
  const roll = rollup(snaps, w);
  const unplugged = apps.filter((a) => snaps[a.slug]?.status === "not_configured");

  return (
    <div className="grid grid-cols-1 gap-6">
      {top}
      {reported.map((a) => (snaps[a.slug] ? <StaleNotice key={a.slug} name={nameOf(a.slug)} snap={snaps[a.slug]} tz={w.tz} /> : null))}

      {unplugged.length ? (
        <div className="flex items-start gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: "rgba(250,178,25,0.09)", color: "#e9cf8a" }}>
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            {unplugged.map((a) => nameOf(a.slug)).join(", ")} {unplugged.length > 1 ? "aren't" : "isn't"} connected yet. Open {unplugged.length > 1 ? "each product" : "its page"} for the two setup steps.
          </p>
        </div>
      ) : null}

      <section aria-label="Portfolio totals" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Users" value={roll.users} format="int" snapshot asOf={asOf} color="#fff" hint="People with an account today, summed across products (for WonderArk and WonderID, the people inside customer businesses)." />
        <StatTile label="New signups" value={roll.newUsers} prev={roll.prevNewUsers} format="int" color="#fff" hint="Signups in the window, summed. A signup is a person for the consumer products and a business or tenant for WonderArk and WonderID." />
        <StatTile label="Monthly active users" value={roll.mau} format="int" snapshot asOf={asOf} color="#fff" hint="Users active in the last 30 days, summed across products (each product defines 'active' itself)." />
        <StatTile label="Paying customers" value={roll.paying} format="int" snapshot asOf={asOf} color="#fff" hint="Accounts on a paid plan today, for the products that record one." />
      </section>

      <section aria-label="Products" className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {reported.map((a) => {
          const s = snaps[a.slug];
          const color = appColor(a.slug);
          const stats = headlineStats(a).slice(0, 4);
          return (
            <Link key={a.slug} href={`/dashboard/${a.slug}?range=${key}`} className="dash-card group block p-4 transition-colors hover:bg-[#1f1f1e]">
              <div className="flex items-start justify-between gap-3">
                <h2 className="flex flex-wrap items-center gap-x-2.5 text-[15px] font-semibold">
                  <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />
                  {nameOf(a.slug)}
                  {s?.status === "ok" && !s.failed ? null : <StatusPill status={s?.failed ? "unreachable" : (s?.status ?? "not_configured")} />}
                </h2>
                <ArrowUpRight className="size-4 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" style={{ color: "#8c8b84" }} />
              </div>
              {s && (s.status === "ok" || s.status === "partial") ? (
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:grid-cols-2">
                  {stats.map((m) => {
                    if (m.kind !== "stat") return null;
                    const r = result(s, m.id, "stat");
                    const d = m.snapshot ? null : delta(r?.value ?? null, r?.prev);
                    return (
                      <div key={m.id}>
                        <dt className="truncate text-xs" style={{ color: "#8c8b84" }}>{m.label}</dt>
                        <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xl font-semibold tabular-nums">{formatValue(r?.value, m.format)}<DeltaChip d={d} good={m.good} suffix="" /></dd>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="mt-3 text-sm" style={{ color: "#8c8b84" }}>{s?.note ?? "Waiting for a connection."}</p>
              )}
            </Link>
          );
        })}
      </section>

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
    </div>
  );
}
