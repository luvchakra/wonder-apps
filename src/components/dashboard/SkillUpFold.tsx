import Link from "next/link";
import { delta, formatValue, shortDay } from "@/lib/dashboard/format";
import { result } from "@/lib/dashboard/load";
import { appBySlug } from "@/lib/dashboard/registry";
import type { AppSnapshot, MetricDef, StatDef, Window } from "@/lib/dashboard/types";
import { addDays, zonedDate } from "@/lib/dashboard/window";
import { MetricBody } from "./AppView";
import { TAP } from "./AppsTable";
import { DeltaChip, Empty, Fold } from "./parts";

const soft = { color: "var(--d-ink-3)" };
const NUMBERS = ["skillup-learners", "skillup-came-back", "skillup-lessons-finished", "skillup-minutes", "skillup-tests", "skillup-certificates"];
/** WonderWorks works the totals out every few hours; older than this, the page says so. */
const OLD_HOURS = 12;

/** The overview's folded part on Skill Up, WonderWorks' courses: how they are used, what to improve and what to plan. */
export function SkillUpFold({ snap, w, range }: { snap: AppSnapshot | undefined; w: Window; range: string }) {
  const app = appBySlug("wonderworks")!;
  const def = (id: string) => app.metrics.find((m) => m.id === id)!;
  const stat = (id: string) => (snap ? result(snap, id, "stat")?.value ?? null : null);
  const mine = app.metrics.filter((m) => m.section === "learning").flatMap((m) => snap?.results[m.id] ?? []);
  const age = stat("skillup-age");
  const why = !mine.length
    ? "WonderWorks doesn't share Skill Up's totals with this page yet. They show here once it does."
    : mine.every((r) => r.kind === "error")
      ? "Skill Up's totals couldn't be read this time."
      : age == null
        ? "WonderWorks hasn't worked out its first Skill Up totals yet."
        : null;
  const learners = stat("skillup-learners");
  const closed = why ? "No numbers yet" : `${learners == null ? "" : `${formatValue(learners, "int")} learner${learners === 1 ? "" : "s"}: `}usage, what to improve, what to plan`;
  return (
    <section aria-label="WonderWorks: Skill Up" className="dash-card px-5 sm:px-6">
      <Fold title="WonderWorks: Skill Up" value={closed}>
        {why || !snap ? <Empty>{why}</Empty> : <Inside snap={snap} w={snap.w ?? w} range={range} age={age!} def={def} />}
      </Fold>
    </section>
  );
}

function Inside({ snap, w, range, age, def }: { snap: AppSnapshot; w: Window; range: string; age: number; def: (id: string) => MetricDef }) {
  const app = appBySlug("wonderworks")!;
  const recorded = result(snap, "skillup-recorded-days", "stat")?.value ?? null;
  const from = recorded == null ? null : addDays(zonedDate(new Date(snap.fetchedAt), "Asia/Kolkata"), 1 - recorded);
  const short = from != null && from > zonedDate(w.start, w.tz);
  const body = (id: string) => <MetricBody m={def(id)} app={app} snap={snap} w={w} />;
  const part = (id: string) => (
    <section aria-label={def(id).label}>
      <h3 className="mb-1 text-sm font-medium" style={{ color: "#fff" }}>{def(id).label}</h3>
      {def(id).hint ? <p className="mb-3 text-xs leading-relaxed" style={soft}>{def(id).hint}</p> : <div className="mb-3" />}
      {body(id)}
    </section>
  );
  return (
    <div className="grid grid-cols-1 gap-7">
      <div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
          {NUMBERS.map((id) => {
            const m = def(id) as StatDef;
            const r = result(snap, id, "stat");
            const v = r?.value ?? null;
            return (
              <div key={id} className="flex flex-col-reverse justify-end gap-0.5">
                <dt className="text-xs leading-tight" style={soft}>{m.label}</dt>
                <dd style={{ color: v == null ? "var(--d-ink-3)" : "#fff" }}>
                  <span className="text-xl tabular-nums">{v == null ? "—" : <Link href={`/dashboard/wonderworks/${id}?range=${range}`} className={TAP}>{formatValue(v, m.format)}</Link>}</span>
                  <span className="ml-2 inline-block"><DeltaChip d={delta(v, r?.prev)} suffix="" /></span>
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="mt-4 max-w-2xl text-xs leading-relaxed" style={soft}>
          Totals only, never who. Our own and test accounts are left out.{" "}
          {from == null ? "Daily records haven't started yet, so these six stay empty or at zero." : short ? `Daily records began on ${shortDay(from)}, so these six count from then, not the full ${w.days} days.` : ""}
          {age > OLD_HOURS ? ` WonderWorks last worked these out ${formatValue(age, "hours")} before this reading.` : ""}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-2">{part("skillup-improve")}{part("skillup-working")}</div>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-2">{part("skillup-learners-per-day")}{part("skillup-funnel")}</div>
      <div>
        <Fold title="Course by course" value="Started, finished, where people stop"><div className="grid grid-cols-1 gap-7">{part("skillup-courses")}{part("skillup-unopened")}</div></Fold>
        <Fold title="What members want next" value="Topics, requests, saved skills"><div className="grid grid-cols-1 gap-7">{part("skillup-topics")}{part("skillup-wanted")}</div></Fold>
        <Fold title="By topic, level and format" value="Which kind of course is used"><div className="grid grid-cols-1 gap-7 lg:grid-cols-2">{part("skillup-by-topic")}{part("skillup-by-kind")}</div></Fold>
      </div>
    </div>
  );
}
