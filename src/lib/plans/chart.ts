import type { Collection, Edit, Plans, RecordOf } from "./schema";

/**
 * The Go live chart: tasks, tickets, decisions, and each app's stages and two dates, drawn from
 * the same records the rest of the plans use. Nothing here is stored separately. A bar's `ref`
 * names it everywhere, and `waits` holds the refs of what must finish first.
 */
export type ChartPlans = Pick<Plans, "businesses" | "tasks" | "issues" | "decisions">;
export type Bar = {
  ref: string;
  kind: "date" | "stage" | "task" | "ticket" | "decision";
  collection: "businesses" | "tasks" | "issues" | "decisions";
  id: string;
  /** For an app's own items: "safe", "charge" or the stage's id. */
  part: string;
  app: string;
  title: string;
  /** "" when only the end is known. */
  start: string;
  /** "" when it has no date yet. */
  end: string;
  waits: string[];
  status: "todo" | "doing" | "waiting" | "lawyer" | "done" | null;
  owner: "you" | "claude" | "pro" | "both" | null;
  /** Where a task belongs in the plan, such as "clear", "register" or "market". */
  phase: string;
};
export type Stage = NonNullable<RecordOf<"businesses">["stages"]>[number];

const DAY = 86_400_000;
export const toDay = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
export const toIso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** An app's stages. Older records keep them as `bars`: [start, end, title]. The first edit stores them as `stages`. */
export function stagesOf(b: RecordOf<"businesses">): Stage[] {
  if (b.stages) return b.stages;
  if (!Array.isArray(b.bars)) return [];
  return b.bars.flatMap((x: unknown, i): Stage[] => {
    if (!Array.isArray(x)) return [];
    const [start, end, title] = x as unknown[];
    return isDate(start) && isDate(end) && start <= end && typeof title === "string" && title ? [{ id: `s${i + 1}`, title, start, end }] : [];
  });
}

const DATES = { safe: "Safe for real people", charge: "Can charge" } as const;

export function toBars(plans: ChartPlans): Bar[] {
  const out: Bar[] = [];
  for (const b of plans.businesses) {
    const own = { collection: "businesses" as const, id: b.id, app: b.id, status: null, owner: null, phase: "" };
    if (b.golive) for (const part of ["safe", "charge"] as const) out.push({ ...own, ref: `businesses/${b.id}/${part}`, kind: "date", part, title: DATES[part], start: "", end: b.golive[part], waits: b.holds?.[part] ?? [] });
    for (const s of stagesOf(b)) out.push({ ...own, ref: `businesses/${b.id}/${s.id}`, kind: "stage", part: s.id, title: s.title, start: s.start, end: s.end, waits: s.after ?? [] });
  }
  for (const t of plans.tasks) if (!t.removed) out.push({ ref: `tasks/${t.id}`, kind: "task", collection: "tasks", id: t.id, part: "", app: t.biz || "hub", title: t.title, start: t.start ?? "", end: t.due ?? "", waits: t.after ?? [], status: t.status, owner: t.owner, phase: typeof t.phase === "string" ? t.phase : "" });
  // Ticket to ticket is the ticket's own "blocked by", so the ticket pages show the same links.
  for (const t of plans.issues) out.push({ ref: `issues/${t.id}`, kind: "ticket", collection: "issues", id: t.id, part: "", app: t.app, title: t.title, start: t.start ?? "", end: t.due ?? "", waits: [...(t.blockedBy ?? []).map((x) => `issues/${x}`), ...(t.after ?? [])], status: t.status, owner: t.who, phase: "" });
  for (const d of plans.decisions) out.push({ ref: `decisions/${d.id}`, kind: "decision", collection: "decisions", id: d.id, part: "", app: "hub", title: d.q, start: d.start ?? "", end: d.due ?? "", waits: d.after ?? [], status: d.answer ? "done" : "todo", owner: "you", phase: "" });
  return out;
}

/** The first and last day a bar covers. Only the end is known: that one day. */
export const span = (b: Pick<Bar, "start" | "end">): [number, number] | null => {
  if (!b.end) return null;
  const end = toDay(b.end);
  return [b.start && b.start <= b.end ? toDay(b.start) : end, end];
};

/** It starts (or, for a single day, falls) before something it waits for has finished. */
export function clash(b: Bar, blocker: Bar): boolean {
  const mine = span(b);
  const theirs = span(blocker);
  if (!mine || !theirs || b.status === "done" || blocker.status === "done") return false;
  // A date can fall on the day the work ends; work that follows other work starts the day after.
  return b.kind === "date" || !b.start ? mine[0] < theirs[1] : mine[0] <= theirs[1];
}

/** Would making `ref` wait for `on` make a loop? */
export function loops(bars: Bar[], ref: string, on: string): boolean {
  const waits = new Map(bars.map((b) => [b.ref, b.waits]));
  const seen = new Set<string>();
  for (const queue = [on]; queue.length; ) {
    const x = queue.pop()!;
    if (x === ref) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    queue.push(...(waits.get(x) ?? []));
  }
  return false;
}

export type ChartEdit = Extract<Edit, { collection: Bar["collection"] }>;
const none = { start: "", end: "" };

/** The record change that gives a bar these dates. `b` is the app's record, needed for its own dates and stages. */
export function withDates(bar: Bar, to: { start: string; end: string } = none, title = bar.title, b?: RecordOf<"businesses">): ChartEdit["patch"] {
  if (bar.kind === "date") return { golive: { ...(b!.golive ?? { safe: "", charge: "", gate: "" }), [bar.part]: to.end } };
  if (bar.kind === "stage") return { stages: stagesOf(b!).map((s) => (s.id === bar.part ? { ...s, title, start: to.start, end: to.end } : s)) };
  return { ...(to.start !== bar.start && { start: to.start }), ...(to.end !== bar.end && { due: to.end }), ...(title !== bar.title && (bar.kind === "decision" ? { q: title } : { title })) };
}

/** The record change that makes a bar wait for exactly these. */
export function withWaits(bar: Bar, waits: string[], b?: RecordOf<"businesses">): ChartEdit["patch"] {
  if (bar.kind === "date") return { holds: { safe: [], charge: [], ...b!.holds, [bar.part]: waits } };
  if (bar.kind === "stage") return { stages: stagesOf(b!).map((s) => (s.id === bar.part ? { ...s, after: waits } : s)) };
  if (bar.kind !== "ticket") return { after: waits };
  const tickets = waits.filter((w) => w.startsWith("issues/")).map((w) => w.slice(7));
  const others = waits.filter((w) => !w.startsWith("issues/"));
  const had = bar.waits.filter((w) => !w.startsWith("issues/"));
  const same = (x: string[], y: string[]) => x.join() === y.join();
  return { ...(!same(tickets, bar.waits.filter((w) => w.startsWith("issues/")).map((w) => w.slice(7))) && { blockedBy: tickets }), ...(!same(others, had) && { after: others }) };
}

/** The plans as they will be once this change is saved. */
export function applyEdit<P extends ChartPlans>(plans: P, e: { collection: Collection; id: string; patch: object }): P {
  if (!(e.collection in plans)) return plans;
  const list = plans[e.collection as keyof ChartPlans] as { id: string }[];
  return { ...plans, [e.collection]: list.map((r) => (r.id === e.id ? { ...r, ...e.patch } : r)) };
}

/** Why this change can't go on the chart, or null. Only what the change itself touches is checked. */
export function chartProblem(plans: ChartPlans, e: Edit): string | null {
  const before = new Map(toBars(plans).map((b) => [b.ref, b]));
  const bars = toBars(applyEdit(plans, e));
  const refs = new Set(bars.map((b) => b.ref));
  for (const b of bars) {
    if (b.collection !== e.collection || b.id !== e.id) continue;
    const old = before.get(b.ref);
    if (b.start && b.start !== old?.start && (!b.end || b.start > b.end)) return b.end ? "It would end before it starts." : "Give it an end date too.";
    for (const w of b.waits) {
      if (old?.waits.includes(w)) continue;
      if (!refs.has(w)) return "One of the linked items isn't there any more. Reload the page.";
      if (loops(bars, b.ref, w)) return "That would make a loop: the two would wait for each other.";
    }
  }
  return null;
}

/** What the page sends to the browser for the chart: no histories, notes or long texts. */
export function forChart(plans: ChartPlans): ChartPlans {
  const meta = <R extends { id: string; version: number }>(r: R) => ({ id: r.id, version: r.version, updatedAt: "", updatedBy: "" });
  return {
    businesses: [...plans.businesses].sort((a, b) => a.order - b.order).map((b) => ({ ...meta(b), name: b.name, order: b.order, golive: b.golive, stages: stagesOf(b), holds: b.holds })),
    tasks: plans.tasks.filter((t) => !t.removed).map((t) => ({ ...meta(t), title: t.title, biz: t.biz, owner: t.owner, status: t.status, start: t.start, due: t.due, after: t.after, focus: t.focus, phase: t.phase })),
    issues: plans.issues.map((t) => ({ ...meta(t), title: t.title, app: t.app, who: t.who, status: t.status, start: t.start, due: t.due, after: t.after, focus: t.focus, blockedBy: t.blockedBy })),
    decisions: plans.decisions.map((d) => ({ ...meta(d), q: d.q, options: [], answer: d.answer, note: "", start: d.start, due: d.due, after: d.after, focus: d.focus })),
  };
}

/** A line under an app: one of its key dates or stages, or a heading for the rest, and what belongs to it. */
export type Milestone = { id: string; title: string; bar: Bar | null; items: Bar[] };
const first = (b: Bar) => span(b)![0];
const bySpan = (x: Bar, y: Bar) => first(x) - first(y) || x.ref.localeCompare(y.ref);
const SHARED = { clear: "Get ready", register: "Set up the company" } as Record<string, string>;

/**
 * One app's dated bars, sorted into its milestones. An item belongs to the first key date that
 * waits for it, directly or through others; with no such link, to the next key date after it ends.
 * Work shared by every app has no key dates, so it is grouped by its place in the plan.
 */
export function milestonesOf(own: Bar[]): Milestone[] {
  const all = new Map(own.map((b) => [b.ref, b]));
  const dated = own.filter((b) => b.end).sort(bySpan);
  const items = dated.filter((b) => b.kind !== "date" && b.kind !== "stage");
  const out: Milestone[] = dated.filter((b) => b.kind === "date" || b.kind === "stage").map((bar) => ({ id: bar.ref, title: bar.title, bar, items: [] }));
  const dates = out.filter((m) => m.bar!.kind === "date");
  const held = new Map<string, Milestone>();
  for (const m of dates)
    for (const queue = [...m.bar!.waits], seen = new Set<string>(); queue.length; ) {
      const ref = queue.pop()!;
      const b = all.get(ref);
      if (!b || b.kind === "date" || seen.has(ref)) continue;
      seen.add(ref);
      if (!held.has(ref)) held.set(ref, m);
      queue.push(...b.waits);
    }
  const app = own[0]?.app ?? "";
  const rest = (name: string) => {
    const id = `${app}/${name}`;
    let m = out.find((x) => x.id === id);
    if (!m) out.push((m = { id, title: name, bar: null, items: [] }));
    return m;
  };
  for (const b of items) (held.get(b.ref) ?? dates.find((m) => m.bar!.end >= b.end) ?? rest(dates.length ? "After these dates" : (SHARED[b.phase] ?? "Other shared work"))).items.push(b);
  return out;
}

/** Where a set of items stands, for the line under a name. */
export function standing(items: Bar[], today: string): { total: number; done: number; late: number } {
  const work = items.filter((b) => b.status);
  return { total: work.length, done: work.filter((b) => b.status === "done").length, late: work.filter((b) => b.status !== "done" && b.end && b.end < today).length };
}
