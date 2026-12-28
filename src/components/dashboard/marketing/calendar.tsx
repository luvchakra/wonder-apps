import Link from "next/link";
import { Camera, Check, Globe, Mail, SquarePlay, type LucideIcon } from "lucide-react";
import { addDays } from "@/lib/dashboard/window";
import { banks, monthDays, onHold, slots, topics, type Slot, type SlotState } from "@/lib/marketing/calendar";
import { weekStart } from "@/lib/marketing/rules";
import { APPS, isApp, KINDS, PLACES, type AppId, type Place } from "@/lib/marketing/schema";
import type { Marketing } from "@/lib/marketing/store";

const ink2 = { color: "var(--d-ink-2)" };
const soft = { color: "var(--d-ink-3)" };
const line = { borderColor: "var(--d-line)" };
const AMBER = "#ffd479";
const appOf = (id: AppId) => APPS.find((a) => a.id === id)!;
const ICON: Record<Place, LucideIcon> = { instagram: Camera, youtube: SquarePlay, email: Mail, website: Globe };
const STATE: Record<SlotState, string> = { done: "Done", making: "Planned, the video is still being made", planned: "Planned", waiting: "Needs your yes", late: "Date passed, not marked done" };
const text = (ymd: string, o: Intl.DateTimeFormatOptions) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });

/** What the address asks for: seven days from `day`, or its month. */
export type CalendarChoice = { view: "week" | "month"; day: string; app: AppId | null };
export function calendarChoice(q: Record<string, string | string[] | undefined>, today: string): CalendarChoice {
  const asked = typeof q.day === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(q.day) && !Number.isNaN(Date.parse(q.day)) ? q.day : null;
  return { view: q.cal === "month" ? "month" : "week", day: asked ?? today, app: isApp(q.app) ? q.app : null };
}
const address = (c: CalendarChoice) => {
  const p = new URLSearchParams({ day: c.day, ...(c.view === "month" ? { cal: "month" } : {}), ...(c.app ? { app: c.app } : {}) });
  return `/dashboard/marketing?${p}#calendar`;
};

/** The channel of one post. When it is out, the mark opens it. */
function Mark({ s }: { s: Slot }) {
  const Icon = ICON[s.platform];
  const label = `${PLACES[s.platform]}, ${KINDS[s.kind]}: ${STATE[s.state]}`;
  const body = <><Icon className="size-3.5" aria-hidden />{s.time || null}{s.state === "making" ? <span aria-hidden>…</span> : null}{s.state === "done" ? <Check className="size-3.5" style={{ color: "#5fd35f" }} aria-hidden /> : null}<span className="sr-only">{label}</span></>;
  const cls = "inline-flex items-center gap-1 whitespace-nowrap tabular-nums";
  return s.state === "done" && s.link ? <a href={s.link} target="_blank" rel="noreferrer" title={label} className={`${cls} underline underline-offset-2`}>{body}</a> : <span title={label} className={cls}>{body}</span>;
}

/** One day. Today starts with what is still to come; what is out is folded under it. */
function Day({ list, now }: { list: Slot[]; now: boolean }) {
  const [out, next] = [list.filter((s) => s.state === "done"), list.filter((s) => s.state !== "done")];
  if (!now || !out.length) return <DayPosts list={list} />;
  return (
    <>
      {next.length ? <DayPosts list={next} /> : null}
      <details className={next.length ? "mt-2" : ""}>
        <summary className="flex min-h-9 cursor-pointer items-center gap-1 text-xs" style={ink2}><Check className="size-3.5" style={{ color: "#5fd35f" }} aria-hidden />{out.length} done today</summary>
        <DayPosts list={out} />
      </details>
    </>
  );
}

function DayPosts({ list }: { list: Slot[] }) {
  if (!list.length) return <p className="text-xs" style={soft}>Nothing</p>;
  return (
    <ul className="grid gap-1.5">
      {topics(list).map((t) => {
        const attention = t.slots.find((s) => s.state === "waiting" || s.state === "late");
        return (
          <li key={t.slots[0].key} className="rounded-md border-l-[3px] py-1 pl-2 pr-1 text-xs" style={{ borderColor: appOf(t.app).color, background: "rgb(255 255 255 / 0.04)", opacity: t.slots.every((s) => s.state === "done") ? 0.7 : 1 }}>
            <span className="flex flex-wrap gap-x-2 gap-y-0.5" style={ink2}>{t.slots.map((s) => <Mark key={s.key} s={s} />)}</span>
            <span className="mt-0.5 line-clamp-2 break-words" title={t.title} style={{ color: "#fff" }}><span className="sr-only">{appOf(t.app).name}: </span>{t.title}</span>
            {attention ? <span className="mt-0.5 block" style={{ color: AMBER }}>{STATE[attention.state]}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Every dated post of every app, as a week or a month. It shows the plan; nothing is posted from here. */
export function Calendar({ m, today, choice, apps }: { m: Marketing; today: string; choice: CalendarChoice; apps: AppId[] }) {
  const all = slots(m.activities.filter((a) => !choice.app || a.app === choice.app), today, m.controls.approval, m.accounts);
  const building = banks(m.activities, m.accounts).filter((b) => !choice.app || b.app === choice.app);
  const byDay = Map.groupBy(all, (s) => s.day);
  const on = (d: string) => byDay.get(d) ?? [];
  const month = choice.view === "month";
  const monday = weekStart(choice.day);
  // Seven days from the chosen one, so that on a Sunday the page still shows what is coming.
  const week = Array.from({ length: 7 }, (_, i) => addDays(month ? monday : choice.day, i));
  const first = `${choice.day.slice(0, 7)}-01`;
  const go = (o: Partial<CalendarChoice>) => address({ ...choice, ...o });
  const [back, next] = month ? [`${addDays(first, -1).slice(0, 7)}-01`, `${addDays(first, 31).slice(0, 7)}-01`] : [addDays(choice.day, -7), addDays(choice.day, 7)];
  const pill = (href: string, label: string, chosen = false, name?: string) => (
    <Link key={label} href={href} scroll={false} aria-label={name} aria-current={chosen ? "true" : undefined} className="inline-flex min-h-9 shrink-0 items-center rounded-full px-3 text-xs" style={{ background: chosen ? "#fff" : "rgb(255 255 255 / 0.06)", color: chosen ? "#0c0c0e" : "var(--d-ink-2)" }}>{label}</Link>
  );
  const heading = (d: string) => (
    <span className="flex items-center gap-1.5 text-xs font-medium" style={{ color: d === today ? "#fff" : "var(--d-ink-2)" }}>
      {text(d, { weekday: "short", day: "numeric", month: "short" })}{d === today ? <span className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ background: "#fff", color: "#0c0c0e" }}>Today</span> : null}
    </span>
  );
  return (
    <section id="calendar" aria-label="Calendar" className="dash-card scroll-mt-4 p-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold" style={{ color: "#fff" }}>{month ? text(first, { month: "long", year: "numeric" }) : `${text(week[0], { day: "numeric", month: "short" })} to ${text(week[6], { day: "numeric", month: "short" })}`}<span className="ml-2 text-xs font-normal" style={soft}>All times in IST</span></h2>
        <nav aria-label="Calendar" className="flex flex-wrap gap-1.5">
          {pill(go({ day: back }), "‹", false, month ? "Month before" : "7 days before")}
          {pill(go({ day: today }), "Today")}
          {pill(go({ day: next }), "›", false, month ? "Next month" : "Next 7 days")}
          <span className="w-2" />
          {pill(go({ view: "week" }), "Week", !month)}
          {pill(go({ view: "month" }), "Month", month)}
        </nav>
      </header>
      {building.map((b) => (
        <p key={b.app} className="mb-4 rounded-md border-l-[3px] px-3 py-2 text-sm" style={{ borderColor: appOf(b.app).color, background: "rgb(255 255 255 / 0.04)", color: "#fff" }}>
          {appOf(b.app).name}: building a bank of videos on {b.on.map((p) => PLACES[p]).join(" and ")}, from {text(b.since, { day: "numeric", month: "long" })}
          <span className="tabular-nums" style={ink2}> · {b.done} of {b.total} up · one after another, as soon as each is ready; today&apos;s times are estimates</span>
        </p>
      ))}
      {onHold(m.activities, m.accounts).filter((h) => !choice.app || h.app === choice.app).map((h) => (
        <p key={`${h.app} ${h.platform}`} className="mb-4 rounded-md border-l-[3px] px-3 py-2 text-sm" style={{ borderColor: AMBER, background: "rgb(255 255 255 / 0.04)", color: "#fff" }}>
          {appOf(h.app).name} on {PLACES[h.platform]} is paused<span className="tabular-nums" style={ink2}> · {h.waiting} waiting · </span><Link href={`/dashboard/marketing/${h.platform}?app=${h.app}`} className="underline underline-offset-2" style={ink2}>Why</Link>
        </p>
      ))}
      {month ? (
        <div className="grid grid-cols-7 border-l border-t" style={line}>
          {week.map((d) => <p key={d} className="border-b border-r px-1.5 py-1 text-xs" style={{ ...line, ...soft }}>{text(d, { weekday: "short" })}</p>)}
          {monthDays(choice.day).map((d) => {
            const l = on(d);
            const attention = l.some((s) => s.state === "waiting" || s.state === "late");
            const inside = d.slice(0, 7) === choice.day.slice(0, 7);
            return (
              <Link key={d} href={go({ view: "week", day: d })} className="block min-h-16 border-b border-r p-1.5 text-xs sm:min-h-20" style={{ ...line, opacity: inside ? 1 : 0.45 }}>
                <span className={d === today ? "rounded-full px-1.5 py-0.5" : ""} style={d === today ? { background: "#fff", color: "#0c0c0e" } : ink2}>{Number(d.slice(8))}</span>
                {[...Map.groupBy(l, (s) => s.app)].map(([app, x]) => (
                  <span key={app} className="mt-1 flex items-center gap-1 tabular-nums" style={ink2}><span className="size-2 shrink-0 rounded-full" style={{ background: appOf(app).color }} aria-hidden />{x.length}<span className="sr-only"> {appOf(app).name}</span></span>
                ))}
                {attention ? <span className="mt-1 block truncate" style={{ color: AMBER }}><span aria-hidden>●</span><span className="sm:sr-only"> </span><span className="sr-only sm:not-sr-only"> needs you</span></span> : null}
              </Link>
            );
          })}
        </div>
      ) : (
        <>
          <div className="hidden grid-cols-7 gap-2 xl:grid">
            {week.map((d) => <div key={d} className="min-w-0 border-t pt-2" style={{ borderColor: d === today ? "#fff" : "var(--d-line)" }}><div className="mb-2">{heading(d)}</div><Day list={on(d)} now={d === today} /></div>)}
          </div>
          <div className="xl:hidden">
            {week.map((d) => (
              <details key={d} open={d === choice.day || undefined} className="border-t" style={line}>
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3">{heading(d)}<span className="text-xs tabular-nums" style={soft}>{on(d).length || "Nothing"}</span></summary>
                <div className="pb-3"><Day list={on(d)} now={d === today} /></div>
              </details>
            ))}
          </div>
        </>
      )}
      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs" style={soft}>
        {apps.length < 2 ? null : <nav aria-label="Calendar app" className="flex flex-wrap gap-1.5">
          {pill(go({ app: null }), "All apps", !choice.app)}
          {apps.map((id) => (
            <Link key={id} href={go({ app: id })} scroll={false} aria-current={choice.app === id ? "true" : undefined} className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3" style={{ background: choice.app === id ? "#fff" : "rgb(255 255 255 / 0.06)", color: choice.app === id ? "#0c0c0e" : "var(--d-ink-2)" }}><span className="size-2 rounded-full" style={{ background: appOf(id).color }} aria-hidden />{appOf(id).name}</Link>
          ))}
        </nav>}
        {(["instagram", "youtube", "email"] as const).map((p) => { const I = ICON[p]; return <span key={p} className="inline-flex items-center gap-1"><I className="size-3.5" aria-hidden />{PLACES[p]}</span>; })}
        <span className="inline-flex items-center gap-1"><Check className="size-3.5" style={{ color: "#5fd35f" }} aria-hidden />Done, opens the post</span>
        <span>No mark: planned</span>
        <span>… still being made</span>
      </footer>
    </section>
  );
}
