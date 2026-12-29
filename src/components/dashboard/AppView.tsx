import Link from "next/link";
import { AlertTriangle, ArrowUpRight, DatabaseZap, PlugZap } from "lucide-react";
import { appColor, SERIES_COLORS } from "@/lib/dashboard/colors";
import { result } from "@/lib/dashboard/load";
import { countsOwnAccounts, OWN_ACCOUNTS_NOTE } from "@/lib/dashboard/own-accounts";
import { SECTION_TITLES, type AppDashboard, type AppSnapshot, type MetricDef, type SectionId, type SeriesDef, type Window } from "@/lib/dashboard/types";
import { statHref } from "@/lib/dashboard/stat-links";
import { daysIn } from "@/lib/dashboard/window";
import { CohortGrid, TimeChart, type ChartSeries } from "./charts";
import { asOfLabel } from "./StoreNotice";
import { BreakdownBars, Card, Empty, Fold, FunnelBars, RowsTable, StatTile, StatusPill } from "./parts";

const OTHER = "#6b6a65";

export function toChart(def: SeriesDef, snap: AppSnapshot, w: Window, color: string): { days: string[]; series: ChartSeries[] } | null {
  const r = result(snap, def.id, "series");
  if (!r) return null;
  const first = def.fromFirstPoint ? r.points.reduce((a, p) => (p.day < a ? p.day : a), "9999") : "";
  const days = daysIn(w).filter((d) => d >= first);
  if (!days.length) return null;
  const idx = new Map(days.map((d, i) => [d, i]));
  const by = new Map<string, number[]>();
  for (const p of r.points) {
    const name = p.series ?? def.label;
    const arr = by.get(name) ?? Array(days.length).fill(0);
    const i = idx.get(p.day);
    if (i != null) arr[i] += p.value;
    by.set(name, arr);
  }
  if (by.size === 0) by.set(def.label, Array(days.length).fill(0));
  let entries = [...by.entries()].sort((a, b) => b[1].reduce((s, v) => s + v, 0) - a[1].reduce((s, v) => s + v, 0));
  if (entries.length > 7) {
    const rest = entries.slice(7);
    entries = [...entries.slice(0, 7), ["Other", days.map((_, i) => rest.reduce((s, [, v]) => s + v[i], 0))]];
  }
  const series = entries.map(([name, values], k) => ({ name, values, color: entries.length === 1 ? color : name === "Other" ? OTHER : SERIES_COLORS[k % SERIES_COLORS.length] }));
  return { days, series };
}

function Unavailable({ message }: { message: string }) {
  return (
    <p className="flex items-start gap-2 rounded-xl px-3 py-3 text-xs" style={{ background: "rgba(230,103,103,0.08)", color: "#f1a3a3" }}>
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Couldn&apos;t read this metric: {message}
    </p>
  );
}

export function SetupPanel({ app, snap }: { app: AppDashboard; snap: AppSnapshot }) {
  const unreachable = snap.status === "unreachable";
  return (
    <div className="dash-card p-6 sm:p-8">
      <span className="grid grid-cols-1 size-11 place-items-center rounded-2xl" style={{ background: "rgba(255,255,255,0.07)" }}>
        {unreachable ? <DatabaseZap className="size-5" style={{ color: "#e66767" }} /> : <PlugZap className="size-5" style={{ color: "#c3c2b7" }} />}
      </span>
      <h2 className="mt-5 text-xl font-semibold">{unreachable ? "The database didn't answer" : "Connect this product"}</h2>
      {app.source === "site" ? (
        <p className="mt-2 max-w-xl text-sm leading-relaxed" style={{ color: "#c3c2b7" }}>This site&apos;s own totals couldn&apos;t be read ({snap.note}). Press Refresh to try again.</p>
      ) : unreachable ? (
        <p className="mt-2 max-w-xl text-sm leading-relaxed" style={{ color: "#c3c2b7" }}>
          The connection was refused or timed out ({snap.note}). Check that <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">{app.envVar}</code> is the pooled, read-only URL and that the database is awake.
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-xl text-sm leading-relaxed" style={{ color: "#c3c2b7" }}>
            WonderApps collects this product&apos;s numbers every few hours through a read-only connection that you control, and stores the totals in its own database.
          </p>
          <ol className="mt-6 grid grid-cols-1 max-w-xl gap-4 text-sm" style={{ color: "#c3c2b7" }}>
            <li className="flex gap-3">
              <span className="grid grid-cols-1 size-6 shrink-0 place-items-center rounded-full text-xs font-semibold" style={{ background: "rgba(255,255,255,0.1)", color: "#fff" }}>1</span>
              <span>
                In the product&apos;s database run <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">docs/dashboard/{app.slug}-readonly.sql</code>. It creates a role that can only <em>count</em> rows, with no access to emails, names or content.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="grid grid-cols-1 size-6 shrink-0 place-items-center rounded-full text-xs font-semibold" style={{ background: "rgba(255,255,255,0.1)", color: "#fff" }}>2</span>
              <span>
                In Vercel (WonderApps project → Settings → Environment Variables) add <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs">{app.envVar}</code> with that role&apos;s pooled connection string, then redeploy.
              </span>
            </li>
          </ol>
        </>
      )}
    </div>
  );
}

/** One metric that isn't a single number: its chart, bars, steps or grid. */
export function MetricBody({ m, app, snap, w }: { m: MetricDef; app: AppDashboard; snap: AppSnapshot; w: Window }) {
  const color = appColor(app.slug);
  const r = snap.results[m.id];
  if (!r) return <Empty />;
  if (r.kind === "error") return <Unavailable message={r.message} />;
  if (m.kind === "series") {
    const c = toChart(m, snap, w, color);
    return c ? <TimeChart days={c.days} series={c.series} format={m.format} kind={m.style ?? "bars"} stacked={m.stacked} label={`${app.slug}-${m.id}`} height={200} /> : <Empty />;
  }
  if (m.kind === "breakdown" && r.kind === "breakdown") return <BreakdownBars items={r.items} color={color} format={m.format} />;
  if (m.kind === "funnel" && r.kind === "funnel") return <FunnelBars steps={r.steps} color={color} />;
  if (m.kind === "table" && r.kind === "table") return <RowsTable columns={m.columns} rows={r.rows} empty={m.empty} />;
  if (m.kind === "cohort" && r.kind === "cohort" && r.cohorts.length) return <CohortGrid cohorts={r.cohorts} color={color} label={m.label} />;
  return <Empty />;
}

const ORDER: SectionId[] = ["audience", "engagement", "product", "revenue", "ai", "learning", "health"];

/** `open`: the section to show unfolded, for links from the Overview. */
export function AppView({ app, snap, w, range, open }: { app: AppDashboard; snap: AppSnapshot; w: Window; range: string; open?: string }) {
  const color = appColor(app.slug);
  const asOf = asOfLabel(snap.fetchedAt, w.tz);
  if (snap.status === "not_configured" || snap.status === "unreachable") return <SetupPanel app={app} snap={snap} />;

  const errors = Object.values(snap.results).filter((r) => r.kind === "error");
  const headline = app.metrics.filter((m) => m.kind === "stat" && m.headline);
  const heroSeries = app.metrics.find((m): m is SeriesDef => m.kind === "series" && m.section === "audience");

  return (
    <div className="grid grid-cols-1 gap-6">
      {countsOwnAccounts(snap) ? <p className="text-sm" style={{ color: "#fad28a" }}>{OWN_ACCOUNTS_NOTE}. This app hasn&apos;t left them out of its numbers yet.</p> : null}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {headline.map((m) => {
          if (m.kind !== "stat") return null;
          const r = result(snap, m.id, "stat");
          return r ? <StatTile key={m.id} label={m.label} value={r.value} prev={r.prev} format={m.format} good={m.good} hint={m.hint} snapshot={m.snapshot} asOf={asOf} color={color} big href={statHref(app.slug, m.id, range)} /> : <Unavailable key={m.id} message={`${m.label} is unavailable.`} />;
        })}
      </div>

      {heroSeries ? (
        (() => {
          const chart = toChart(heroSeries, snap, w, color);
          return chart ? (
            <section className="dash-card px-5 sm:px-6" aria-label={heroSeries.label}><Fold title={heroSeries.label}>
              <TimeChart days={chart.days} series={chart.series} format={heroSeries.format} kind={heroSeries.style ?? "area"} stacked={heroSeries.stacked} label={`${app.slug}-${heroSeries.id}`} height={240} />
            </Fold></section>
          ) : null;
        })()
      ) : null}

      <div className="dash-card px-5 empty:hidden sm:px-6">
      {ORDER.map((sec) => {
        const defs = app.metrics.filter((m) => m.section === sec && !(m.kind === "stat" && m.headline) && m.id !== heroSeries?.id);
        // A section whose every number is still the product's to share has nothing to open.
        if (!defs.some((m) => !m.optional || snap.results[m.id])) return null;
        const { title, blurb } = app.sections?.[sec] ?? SECTION_TITLES[sec];
        const stats = defs.filter((m) => m.kind === "stat");
        const rest = defs.filter((m) => m.kind !== "stat");
        return (
          <details key={`${sec}${open === sec}`} id={sec} open={open === sec} className="fold scroll-mt-6 border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <summary>
              <span className="min-w-0 flex-1">
                <h2 className="text-[15px] font-semibold">{title}</h2>
                <span className="block text-xs" style={{ color: "#8c8b84" }}>{blurb}</span>
              </span>
            </summary>
            <div className="grid grid-cols-1 gap-4 pb-5 pt-1">
            {stats.length ? (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-4">
                {stats.map((m) => {
                  if (m.kind !== "stat") return null;
                  const r = result(snap, m.id, "stat");
                  return r ? <StatTile key={m.id} label={m.label} value={r.value} prev={r.prev} format={m.format} good={m.good} hint={m.hint} snapshot={m.snapshot} asOf={asOf} color={color} href={statHref(app.slug, m.id, range)} /> : null;
                })}
              </div>
            ) : null}
            <div className="grid grid-cols-1 grid-flow-dense gap-4 lg:grid-cols-2">
              {rest.map((m, idx) => {
                const r = snap.results[m.id];
                if (!r) return null;
                const narrow = rest.filter((x) => x.kind === "breakdown" || x.kind === "funnel");
                const lastNarrow = narrow.length % 2 === 1 && narrow[narrow.length - 1]?.id === m.id;
                const wide = m.kind === "cohort" || (m.kind === "series" && (m.stacked || false)) || lastNarrow;
                void idx;
                return (
                  <Card key={m.id} title={m.label} hint={m.hint} className={wide ? "lg:col-span-2" : ""}>
                    <MetricBody m={m} app={app} snap={snap} w={w} />
                  </Card>
                );
              })}
            </div>
            </div>
          </details>
        );
      })}
      </div>

      {errors.length ? (
        <details className="dash-card p-5 text-sm" style={{ color: "#c3c2b7" }}>
          <summary className="cursor-pointer font-medium">{errors.length} metric{errors.length > 1 ? "s" : ""} couldn&apos;t be read</summary>
          <ul className="mt-3 grid grid-cols-1 gap-2 text-xs">
            {errors.map((e) => (
              <li key={e.id}>
                <code className="rounded bg-white/10 px-1.5 py-0.5">{e.id}</code> {e.kind === "error" ? e.message : ""}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs" style={{ color: "#8c8b84" }}>Most often the database role hasn&apos;t been granted that table yet, or a migration hasn&apos;t run. Re-run <code>docs/dashboard/{app.slug}-readonly.sql</code>.</p>
        </details>
      ) : null}
    </div>
  );
}

export function AppHeader({ app, name, snap, tagline }: { app: AppDashboard; name: string; snap: AppSnapshot; tagline: string }) {
  return (
    <header>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
        <StatusPill status={snap.failed ? "unreachable" : snap.status} />
      </div>
      <details className="mt-1 max-w-2xl text-xs leading-relaxed" style={{ color: "#8c8b84" }}>
        <summary className="min-h-8 cursor-pointer py-1.5">About these numbers</summary>
        <div className="grid grid-cols-1 gap-1.5">
        {tagline ? <p>{tagline}</p> : null}
        <p>
          <strong style={{ color: "#c3c2b7" }}>Watch first:</strong> {app.focus}
        </p>
        <p>
          <strong style={{ color: "#c3c2b7" }}>{app.source === "site" ? <>How it is counted:</> : <>How &ldquo;active&rdquo; is counted:</>}</strong> {app.activeDefinition}{app.source === "site" && snap.note ? ` ${snap.note}` : ""}
        </p>
      </div>
      <Link href={app.source === "site" ? "/" : `/startups/${app.slug}`} className="mt-2 inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline" style={{ color: "#8c8b84" }}>
        Public page <ArrowUpRight className="size-3" />
      </Link>
      </details>
    </header>
  );
}
