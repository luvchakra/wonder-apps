"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { daysWithData, fitAxis } from "@/lib/dashboard/axis";
import { formatExact, formatValue, shortDay } from "@/lib/dashboard/format";
import type { Format } from "@/lib/dashboard/types";

/** A null value is a day with no data: a gap in the line, "—" in the tooltip and table, never a zero. */
export type ChartSeries = { name: string; color: string; values: (number | null)[] };

const AXIS = "#8c8b84";
const GRID = "rgba(255,255,255,0.07)";
const SURFACE = "#1a1a19";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(260, el.clientWidth)));
    ro.observe(el);
    setW(Math.max(260, el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Length of one colour where lines run over each other. */
const DASH = 9;

/** A run of days cut where the lines that share it change. */
function stretches(run: number[], sharedAt: (i: number) => number[]) {
  const out: { from: number; to: number; shared: number[] }[] = [];
  for (const i of run.slice(1)) {
    const shared = sharedAt(i);
    const last = out.at(-1);
    if (last && last.shared.join() === shared.join()) last.to = i;
    else out.push({ from: i - 1, to: i, shared });
  }
  return out;
}

/** A day's point; lines that meet there each get their slice of it. */
function Slice({ cx, cy, color, part, of }: { cx: number; cy: number; color: string; part: number; of: number }) {
  if (of === 1) return <circle cx={cx} cy={cy} r={3.5} fill={color} />;
  const r = 6;
  const at = (k: number) => `${cx + r * Math.sin((2 * Math.PI * k) / of)},${cy - r * Math.cos((2 * Math.PI * k) / of)}`;
  return <path d={`M${cx},${cy} L${at(part)} A${r},${r} 0 0 1 ${at(part + 1)} Z`} fill={color} />;
}

/**
 * Daily series as an area (one series) or bars (stacked or single). One shared x for every
 * series, so the crosshair tooltip lists them all; values lead, names follow. Legend whenever
 * there are two or more series; a table view is one click away. Lines are drawn over the days that have data, by date;
 * where several lines run over each other they share the stretch as dashes, and a shared point is cut like a cake.
 */
export function TimeChart({
  days: allDays,
  series: allSeries,
  format,
  kind = "area",
  stacked = false,
  height = 220,
  label,
}: {
  days: string[];
  series: ChartSeries[];
  format: Format;
  kind?: "area" | "bars";
  stacked?: boolean;
  height?: number;
  label: string;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const padL = 38;
  const padR = 10;
  const padT = 10;
  const padB = 24;
  const iw = width - padL - padR;
  const ih = height - padT - padB;
  const lines = kind === "area";
  const { days, series } = useMemo(() => {
    const [from, to] = lines ? daysWithData(allDays, allSeries.map((s) => s.values)) : [0, allDays.length];
    return { days: allDays.slice(from, to), series: allSeries.map((s) => ({ ...s, values: s.values.slice(from, to) })) };
  }, [allDays, allSeries, lines]);
  const n = days.length;

  const totals = useMemo(() => days.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0)), [days, series]);
  const known = stacked && !lines ? totals : (lines ? series : series.slice(0, 1)).flatMap((s) => s.values.filter((v): v is number => v != null));
  const { lo, hi, ticks } = fitAxis(known, { whole: format === "int", fromZero: !lines, cap: format === "pct" ? 100 : undefined });
  const time = days.map((d) => Date.parse(d));
  const span = time[n - 1] - time[0];
  const x = (i: number) => padL + (!lines ? (iw / n) * (i + 0.5) : span > 0 ? (iw * (time[i] - time[0])) / span : iw / 2);
  const y = (v: number) => padT + ih - ((v - lo) / (hi - lo)) * ih;
  const labelled = new Set([0, n - 1]);
  for (let i = 1, last = x(0); i < n - 1; i++) {
    if (x(i) - last >= 76 && x(n - 1) - x(i) >= 84) {
      labelled.add(i);
      last = x(i);
    }
  }
  /** The lines that would cover each other here (and at `i - 1`, for a stretch). */
  const near = (a: number | null, b: number) => a != null && Math.abs(y(a) - y(b)) < 1.5;
  const together = (i: number, v: number, before?: number) => series.flatMap((s, k) => (near(s.values[i], v) && (before === undefined || near(s.values[i - 1], before)) ? [k] : []));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = !lines ? Math.floor(((px - padL) / iw) * n) : days.reduce((best, _, k) => (Math.abs(x(k) - px) < Math.abs(x(best) - px) ? k : best), 0);
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const tipLeft = hover == null ? 0 : x(hover);
  const flip = tipLeft > width * 0.6;

  return (
    <div>
      <div ref={ref} className="relative" style={{ height }}>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${label}. ${series.map((s) => s.name).join(", ")} per day, ${shortDay(days[0])} to ${shortDay(days[n - 1])}.`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          style={{ touchAction: "pan-y", display: "block" }}
        >
          <defs>
            {series.map((s, k) => (
              <linearGradient key={k} id={`g-${label.replace(/\W/g, "")}-${k}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.32" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS}>
                {formatValue(t, format)}
              </text>
            </g>
          ))}
          {days.map((d, i) =>
            labelled.has(i) ? (
              <text key={d} x={x(i)} y={height - 6} textAnchor={n === 1 || (!lines && iw / n > 48) ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize="11" fill={AXIS}>
                {shortDay(d)}
              </text>
            ) : null,
          )}

          {kind === "bars"
            ? days.map((d, i) => {
                const bw = Math.max(2, Math.min(28, (iw / n) * 0.7));
                let acc = 0;
                return (
                  <g key={d} opacity={hover == null || hover === i ? 1 : 0.55}>
                    {(stacked ? series : series.slice(0, 1)).map((s, k) => {
                      const v = s.values[i] ?? 0;
                      const y0 = y(acc);
                      const y1 = y(acc + v);
                      if (stacked) acc += v;
                      const h = Math.max(0, y0 - y1 - (stacked && k > 0 ? 2 : 0));
                      if (v <= 0) return null;
                      return <rect key={k} x={x(i) - bw / 2} y={y1} width={bw} height={h} rx={Math.min(4, bw / 2)} fill={s.color} stroke={SURFACE} strokeWidth={0} />;
                    })}
                  </g>
                );
              })
            : series.map((s, k) => {
                // Runs of consecutive days with data; a null breaks the line instead of dropping it to zero.
                const runs: number[][] = [];
                s.values.forEach((v, i) => {
                  if (v == null) return;
                  const last = runs[runs.length - 1];
                  if (last && last[last.length - 1] === i - 1) last.push(i);
                  else runs.push([i]);
                });
                return (
                  <g key={k}>
                    {runs.map((run) => {
                      const pts = run.map((i) => `${x(i)},${y(s.values[i] as number)}`);
                      return (
                        <g key={run[0]}>
                          {series.length === 1 && lo === 0 ? <path d={`M${x(run[0])},${y(0)} L${pts.join(" L")} L${x(run[run.length - 1])},${y(0)} Z`} fill={`url(#g-${label.replace(/\W/g, "")}-${k})`} /> : null}
                          {stretches(run, (i) => together(i, s.values[i] as number, s.values[i - 1] as number)).map(({ from, to, shared }) => {
                            const at = shared.indexOf(k);
                            const d = `M${pts.slice(run.indexOf(from), run.indexOf(to) + 1).join(" L")}`;
                            return shared.length === 1 ? (
                              <path key={from} d={d} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                            ) : (
                              <path key={from} d={d} fill="none" stroke={s.color} strokeWidth={3} strokeDasharray={`${DASH} ${DASH * (shared.length - 1)}`} strokeDashoffset={x(from) - DASH * at} />
                            );
                          })}
                          {run.filter((i) => run.length === 1 || n <= 10).map((i) => {
                            const shared = together(i, s.values[i] as number);
                            return <Slice key={i} cx={x(i)} cy={y(s.values[i] as number)} color={s.color} part={shared.indexOf(k)} of={shared.length} />;
                          })}
                        </g>
                      );
                    })}
                  </g>
                );
              })}

          {hover != null ? (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="rgba(255,255,255,0.28)" />
              {kind === "area"
                ? series.map((s, k) => {
                    const v = s.values[hover];
                    return v == null ? null : <circle key={k} cx={x(hover)} cy={y(v)} r={4} fill={s.color} stroke={SURFACE} strokeWidth={2} />;
                  })
                : null}
            </g>
          ) : null}
        </svg>
        {hover != null ? (
          <div className="dash-tip" style={{ top: 8, left: flip ? undefined : Math.min(tipLeft + 14, width - 170), right: flip ? Math.max(8, width - tipLeft + 14) : undefined }}>
            <p style={{ color: "#8c8b84", marginBottom: 6 }}>{shortDay(days[hover])}</p>
            {series.map((s) => (
              <p key={s.name} className="flex items-center gap-2" style={{ margin: "3px 0" }}>
                <span style={{ width: 12, height: 3, borderRadius: 2, background: s.color, flex: "none" }} />
                <strong style={{ color: "#fff", fontSize: 13 }}>{formatExact(s.values[hover], format)}</strong>
                <span style={{ color: "#c3c2b7" }}>{s.name}</span>
              </p>
            ))}
            {series.length > 1 && stacked ? (
              <p style={{ margin: "6px 0 0", paddingTop: 6, borderTop: "1px solid rgba(255,255,255,0.1)", color: "#c3c2b7" }}>
                <strong style={{ color: "#fff" }}>{formatExact(totals[hover], format)}</strong> total
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {series.length > 1 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" style={{ color: "#c3c2b7" }}>
            {series.map((s) => (
              <li key={s.name} className="flex items-center gap-1.5">
                <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />
                {s.name}
              </li>
            ))}
          </ul>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => setTable((t) => !t)} className="text-xs underline-offset-4 hover:underline" style={{ color: "#8c8b84" }} aria-expanded={table}>
          {table ? "Hide table" : "View as table"}
        </button>
      </div>
      {table ? (
        <div className="mt-3 max-h-56 overflow-auto rounded-xl border text-xs" style={{ borderColor: "rgba(255,255,255,0.09)" }}>
          <table className="w-full">
            <thead style={{ color: "#8c8b84", position: "sticky", top: 0, background: "#212120" }}>
              <tr>
                <th className="px-3 py-2 text-left font-medium">Day</th>
                {series.map((s) => (
                  <th key={s.name} className="px-3 py-2 text-right font-medium">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d, i) => (
                <tr key={d} style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <td className="px-3 py-1.5" style={{ color: "#c3c2b7" }}>{shortDay(d)}</td>
                  {series.map((s) => (
                    <td key={s.name} className="px-3 py-1.5 text-right tabular-nums">
                      {formatExact(s.values[i], format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

/** Weekly retention heat-grid: one hue, light to dark; every cell is its own hover target. */
export function CohortGrid({ cohorts, color, label }: { cohorts: { cohort: string; size: number; weeks: (number | null)[] }[]; color: string; label: string }) {
  const [tip, setTip] = useState<{ c: string; w: number; v: number; size: number } | null>(null);
  const cols = Math.max(...cohorts.map((c) => c.weeks.length), 1);
  return (
    <div className="relative" role="table" aria-label={label}>
      <div className="grid gap-1 text-[11px]" style={{ gridTemplateColumns: `76px 44px repeat(${cols}, minmax(0, 1fr))`, color: "#8c8b84" }} role="row">
        <span>Cohort</span>
        <span className="text-right">Size</span>
        {Array.from({ length: cols }, (_, w) => (
          <span key={w} className="text-center">
            {w === 0 ? "Wk 0" : `+${w}`}
          </span>
        ))}
      </div>
      <div className="mt-1.5 grid gap-1">
        {cohorts.map((c) => (
          <div key={c.cohort} className="grid items-center gap-1 text-xs" style={{ gridTemplateColumns: `76px 44px repeat(${cols}, minmax(0, 1fr))` }} role="row">
            <span style={{ color: "#c3c2b7" }}>{shortDay(c.cohort)}</span>
            <span className="text-right tabular-nums" style={{ color: "#8c8b84" }}>{c.size}</span>
            {Array.from({ length: cols }, (_, w) => {
              const v = c.weeks[w];
              const has = v != null;
              return (
                <button
                  key={w}
                  type="button"
                  disabled={!has}
                  onPointerEnter={() => has && setTip({ c: c.cohort, w, v: v as number, size: c.size })}
                  onPointerLeave={() => setTip(null)}
                  onFocus={() => has && setTip({ c: c.cohort, w, v: v as number, size: c.size })}
                  onBlur={() => setTip(null)}
                  className="h-8 rounded-md text-[11px] tabular-nums outline-offset-2 focus-visible:outline focus-visible:outline-white"
                  style={{
                    background: has ? `color-mix(in oklab, ${color} ${Math.round(10 + (v as number) * 0.85)}%, #1a1a19)` : "transparent",
                    border: has ? "none" : "1px dashed rgba(255,255,255,0.07)",
                    color: has && (v as number) > 28 ? "#fff" : "#c3c2b7",
                  }}
                  aria-label={has ? `Cohort ${shortDay(c.cohort)}, week ${w}: ${(v as number).toFixed(0)} percent active` : undefined}
                >
                  {has ? `${(v as number).toFixed(0)}` : ""}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs" style={{ color: "#8c8b84" }}>
        {tip ? (
          <>
            <strong style={{ color: "#fff" }}>{tip.v.toFixed(1)}%</strong> of the {tip.size} who joined the week of {shortDay(tip.c)} were active {tip.w === 0 ? "in their first week" : `${tip.w} week${tip.w > 1 ? "s" : ""} later`}.
          </>
        ) : (
          "Percent of each signup-week cohort that came back, week by week."
        )}
      </p>
    </div>
  );
}
