"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as Pointer, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Link2, Minus, Plus, Redo2, Undo2, X } from "lucide-react";
import { applyEdit, clash, loops, milestonesOf, span, standing, stagesOf, toBars, toDay, toIso, withDates, withWaits, type Bar, type ChartEdit, type ChartPlans, type Milestone } from "@/lib/plans/chart";
import { day } from "@/lib/plans/items";
import { OWNER, STATUS, TASK_STATUS, ticketNumber } from "@/lib/plans/tickets";
import { btn, field, fieldStyle, outline, soft, solid, useSave } from "./client";

const ROW = 48;
const HEAD = 48;
/** Pixels per day, from half a year on a screen to a few weeks. */
const ZOOM = [2, 4, 7, 14, 26];
const KIND = { stage: "Stage", task: "Task", ticket: "Ticket", decision: "Decision", date: "Key date" } as const;
/** Validated on the dashboard's card colour. Key dates and decisions are neutral, told apart by shape and name. */
const COLOR = { stage: "#338ced", task: "#00a888", ticket: "#e76624", decision: "#c3c2b7", date: "#ffffff" } as const;
const select = "h-10 rounded-xl border px-2 text-sm";

type Change = { collection: Bar["collection"]; id: string; patch: ChartEdit["patch"] };
type Local = { patch: object; version: number | null; pending: number };
/** One step back or forward: the change that takes it, and the save it belongs to. */
type Step = { n: number; change: Change };
type Mode = "move" | "start" | "end" | "link";
type Drag = { ref: string; mode: Mode; x: number; y: number; scroll: number; days: number; moved: boolean; over: string | null; px: number; py: number };
type Lane = { id: string; name: string; milestones: Milestone[] };
type Row = { lane: Lane } | { group: Milestone; app: string } | { bar: Bar };

const keyOf = (c: Pick<Change, "collection" | "id">) => `${c.collection}/${c.id}`;
/** What a field holds when a record has never had it, so a first change can be undone. */
const UNSET: Record<string, unknown> = { start: "", due: "", after: [], blockedBy: [], stages: [], removed: false, holds: { safe: [], charge: [] } };

/**
 * The chart's own copy of the records: a change shows at once, is saved in order, and goes back if
 * it can't be saved. Every save still names the version it was based on.
 */
function useChart(server: ChartPlans) {
  const router = useRouter();
  const { send, note, setMsg } = useSave();
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [undo, setUndo] = useState<Step[]>([]);
  const [redo, setRedo] = useState<Step[]>([]);
  const live = useRef({ queue: Promise.resolve() as Promise<unknown>, epoch: 0, n: 0, known: {} as Record<string, number> });

  const versionOf = (key: string) => {
    const [c, id] = key.split("/") as [Bar["collection"], string];
    return server[c].find((r) => r.id === id)?.version ?? 0;
  };
  let plans = server;
  for (const [key, l] of Object.entries(local)) {
    const [collection, id] = key.split("/") as [Bar["collection"], string];
    if (l.version === null || l.version > versionOf(key)) plans = applyEdit(plans, { collection, id, patch: l.patch });
  }

  /** The change that puts back what this one is about to replace. */
  function opposite(change: Change): Change {
    const rec = plans[change.collection].find((r) => r.id === change.id) as Record<string, unknown> | undefined;
    return { ...change, patch: Object.fromEntries(Object.keys(change.patch).map((k) => [k, k === "removed" ? !(change.patch as { removed: boolean }).removed : (rec?.[k] ?? UNSET[k])])) as ChartEdit["patch"] };
  }

  function commit(change: Change, done: string, from: "edit" | "undo" | "redo" = "edit") {
    const key = keyOf(change);
    const s = live.current;
    const base = versionOf(key) || 1;
    const epoch = s.epoch;
    const n = ++s.n;
    const back = { n, change: opposite(change) };
    if (from === "undo") setRedo((l) => [...l, back]);
    else setUndo((l) => [...l.slice(-49), back]);
    if (from === "edit") setRedo([]);
    setLocal((l) => {
      const now = l[key];
      const stale = !now || (now.version !== null && now.version <= versionOf(key));
      return { ...l, [key]: { patch: { ...(stale ? {} : now.patch), ...change.patch }, version: null, pending: (now?.pending ?? 0) + 1 } };
    });
    s.queue = s.queue.then(async () => {
      if (epoch !== s.epoch) return; // it was built on a change that didn't save
      const r = await send({ action: "edit", edit: { ...change, version: Math.max(base, s.known[key] ?? 0) } }, done);
      if (r?.version) {
        s.known[key] = r.version;
        setLocal((l) => (l[key] ? { ...l, [key]: { ...l[key], pending: l[key].pending - 1, version: l[key].pending > 1 ? null : r.version! } } : l));
      } else {
        s.epoch++;
        setLocal({});
        setUndo((u) => u.filter((x) => x.n < n));
        setRedo([]);
        router.refresh();
      }
    });
  }

  function step(way: "undo" | "redo") {
    const last = (way === "undo" ? undo : redo).at(-1);
    if (!last) return;
    (way === "undo" ? setUndo : setRedo)((l) => l.slice(0, -1));
    const { change } = last;
    const key = keyOf(change);
    if (versionOf(key) > (live.current.known[key] ?? 0) && !local[key]?.pending) {
      setMsg({ ok: false, text: `That item was changed somewhere else since, so there was nothing to ${way}.` });
      return;
    }
    const rec = plans[change.collection].find((r) => r.id === change.id);
    const name = rec && ("title" in rec ? rec.title : "q" in rec ? rec.q : rec.name);
    commit(change, `${way === "undo" ? "Undone" : "Done again"}${name ? `: ${name}` : ""}.`, way);
    return change.collection === "businesses" ? undefined : key;
  }

  async function add(task: object, done: string) {
    const r = await send({ action: "add", task }, done);
    if (r?.id) {
      const n = ++live.current.n;
      live.current.known[`tasks/${r.id}`] = 1;
      setUndo((u) => [...u, { n, change: { collection: "tasks", id: r.id!, patch: { removed: true } } }]);
      setRedo([]);
    }
    return r?.id ? `tasks/${r.id}` : null;
  }
  return { plans, commit, add, step, canUndo: undo.length > 0, canRedo: redo.length > 0, note };
}

/** The dates a bar would have after dragging it this many days. */
function dragged(b: Bar, mode: Mode, days: number): { start: string; end: string } {
  const s = span(b);
  if (!s || mode === "link" || !days) return { start: b.start, end: b.end };
  if (mode === "move") return { start: b.start && toIso(toDay(b.start) + days), end: toIso(s[1] + days) };
  if (mode === "start") return { start: toIso(Math.min(s[0] + days, s[1])), end: b.end };
  return { start: toIso(s[0]), end: toIso(Math.max(s[1] + days, s[0])) };
}

export function GoLiveChart({ plans: server, today }: { plans: ChartPlans; today: string }) {
  const { plans, commit, add, step, canUndo, canRedo, note } = useChart(server);
  const [zoom, setZoom] = useState(1);
  const [app, setApp] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [done, setDone] = useState(false);
  /** Apps and milestones that are open. None at first: one line per app. */
  const [opened, setOpened] = useState<string[]>([]);
  /** The item last touched. The lines above it open, wherever its dates or links put it. */
  const [follow, setFollow] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const center = useRef<number | null>(null);
  const wasDrag = useRef(false); // the click that ends a drag doesn't open the item
  const opener = useRef<HTMLElement | null>(null);

  const bars = toBars(plans);
  const byRef = new Map(bars.map((b) => [b.ref, b]));
  const apps = [{ id: "hub", name: "Shared work" }, ...plans.businesses.filter((b) => b.id !== "hub").map((b) => ({ id: b.id, name: b.name }))];
  const bizOf = (b: Bar) => plans.businesses.find((x) => x.id === b.id);
  const appName = (id: string) => apps.find((a) => a.id === id)?.name ?? id;

  const w = ZOOM[zoom];
  const inView = bars.filter((b) => b.end && (!app || b.app === app) && (marketing || b.phase !== "market" || b.ref === picked));
  const shown = inView.filter((b) => done || b.status !== "done" || b.ref === picked);
  const ends = inView.flatMap((b) => span(b)!);
  const first = Math.min(toDay(today), ...ends) - 14;
  const last = Math.max(toDay(today) + 90, ...ends) + 45;
  const width = (last - first + 1) * w;

  const lanes: Lane[] = apps.filter((a) => !app || a.id === app).map((a) => ({ ...a, milestones: milestonesOf(inView.filter((b) => b.app === a.id)) }));
  const isOpen = (id: string) => opened.includes(id);
  const rows: Row[] = [];
  for (const lane of lanes) {
    rows.push({ lane });
    if (!isOpen(lane.id)) continue;
    for (const group of lane.milestones) {
      rows.push({ group, app: lane.id });
      if (isOpen(group.id)) for (const bar of group.items) if (shown.includes(bar)) rows.push({ bar });
    }
  }
  /** Only bars with a line of their own; links between hidden items aren't drawn. */
  const rowOf = new Map(rows.flatMap((r, i) => ("bar" in r ? [[r.bar.ref, i] as const] : "group" in r && r.group.bar ? [[r.group.bar.ref, i] as const] : [])));

  const above = lanes.flatMap((l) => l.milestones.flatMap((m) => (m.items.some((b) => b.ref === follow) ? [l.id, m.id] : m.bar?.ref === follow && m.bar?.kind === "stage" ? [l.id] : [])));
  if (above.some((id) => !isOpen(id))) setOpened([...new Set([...opened, ...above])]);
  function toggle(id: string) {
    setFollow(null);
    setOpened(isOpen(id) ? opened.filter((x) => x !== id) : [...opened, id]);
  }
  const everything = lanes.flatMap((l) => [l.id, ...l.milestones.filter((m) => m.items.length).map((m) => m.id)]);

  const view = (b: Bar): Bar => (drag?.ref === b.ref ? { ...b, ...dragged(b, drag.mode, drag.days) } : b);
  const box = (b: Bar) => {
    const [s, e] = span(view(b))!;
    const real = (e - s + 1) * w;
    const wide = b.kind === "date" ? 18 : Math.max(real, 14);
    return b.kind === "date" ? { left: (s - first + 0.5) * w - 9, width: wide } : { left: (e - first + 1) * w - wide, width: wide };
  };
  const clashes = shown.filter((b) => b.waits.some((r) => byRef.has(r) && clash(view(b), view(byRef.get(r)!))));

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (center.current === null) el.scrollLeft = (toDay(today) - first - 7) * w; // open just before today
    else el.scrollLeft = (center.current - first) * w - el.clientWidth / 2;
    // Only when the scale changes: a refresh or an edit must not move the chart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  // A phone starts zoomed out, so the milestones fit beside the names.
  useEffect(() => {
    if (window.innerWidth >= 640) return;
    const id = requestAnimationFrame(() => setZoom(0));
    return () => cancelAnimationFrame(id);
  }, []);

  function close() {
    setPicked(null);
    setAdding(null);
    opener.current?.focus({ preventScroll: true });
    opener.current = null;
  }

  function back(way: "undo" | "redo") {
    const ref = step(way);
    if (ref) setFollow(ref);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
        // In a text box the browser's own undo applies.
        if (e.target instanceof Element && e.target.closest("textarea, [contenteditable=true], input:not([type=checkbox], [type=radio])")) return;
        e.preventDefault();
        if (!drag) back(key === "y" || e.shiftKey ? "redo" : "undo");
        return;
      }
      if (e.key !== "Escape") return;
      if (drag) setDrag(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function zoomTo(z: number) {
    const el = scroller.current;
    if (el) center.current = first + (el.scrollLeft + el.clientWidth / 2) / w;
    setZoom(z);
  }
  function open(ref: string, from: HTMLElement) {
    opener.current = from;
    setAdding(null);
    setPicked(ref);
    if (byRef.get(ref)?.kind !== "date") setFollow(ref);
    // Bring its bar into view, to the right of the names.
    const el = scroller.current;
    const b = byRef.get(ref);
    if (el && b?.end) {
      const at = box(b);
      const names = el.querySelector<HTMLElement>("[data-names]")?.offsetWidth ?? 0;
      const seen = el.clientWidth - names;
      if (at.left < el.scrollLeft || at.left + Math.min(at.width + 60, seen) > el.scrollLeft + seen) el.scrollTo({ left: at.left - Math.max(30, (seen - at.width) / 2) });
    }
    // On a phone the panel covers the lower half, so bring the item above it.
    if (window.innerWidth < 1024) requestAnimationFrame(() => {
      const top = from.getBoundingClientRect().top;
      if (top > window.innerHeight * 0.4) window.scrollBy({ top: top - window.innerHeight * 0.3 });
    });
  }

  const save = (b: Bar, patch: ChartEdit["patch"], text: string) => {
    if (b.kind !== "date") setFollow(b.ref);
    commit({ collection: b.collection, id: b.id, patch }, text);
  };
  const setDates = (b: Bar, to: { start: string; end: string }) => save(b, withDates(b, to, b.title, bizOf(b)), `Saved: ${b.title}.`);
  const setWaits = (b: Bar, waits: string[], text: string) => save(b, withWaits(b, waits, bizOf(b)), text);
  const canLink = (from: string, to: string | null): to is string => Boolean(to && to !== from && byRef.has(to) && !byRef.get(to)!.waits.includes(from) && !loops(bars, to, from));

  function down(e: Pointer<HTMLElement>, b: Bar, mode: Mode) {
    if (e.button !== 0 || drag) return;
    // With a finger, an item that isn't picked yet scrolls the chart as usual.
    if (e.pointerType !== "mouse" && picked !== b.ref) return;
    wasDrag.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ ref: b.ref, mode, x: e.clientX, y: e.clientY, scroll: scroller.current!.scrollLeft, days: 0, moved: false, over: null, px: e.clientX, py: e.clientY });
  }
  function move(e: Pointer<HTMLElement>) {
    const el = scroller.current;
    if (!drag || !el) return;
    const r = el.getBoundingClientRect();
    if (drag.moved && e.clientX > r.right - 14) el.scrollLeft += 4;
    if (drag.moved && e.clientX < r.left + 14) el.scrollLeft -= 4;
    const dx = e.clientX - drag.x + el.scrollLeft - drag.scroll;
    const moved = drag.moved || Math.abs(dx) > 4 || (drag.mode === "link" && Math.abs(e.clientY - drag.y) > 4);
    const over = drag.mode === "link" ? (document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-ref]")?.dataset.ref ?? null) : null;
    setDrag({ ...drag, days: moved ? Math.round(dx / w) : 0, moved, over, px: e.clientX, py: e.clientY });
  }
  function up() {
    if (!drag) return;
    const b = byRef.get(drag.ref);
    setDrag(null);
    if (!b || !drag.moved) return;
    wasDrag.current = true;
    if (drag.mode === "link") {
      if (canLink(drag.ref, drag.over)) {
        const to = byRef.get(drag.over)!;
        setWaits(to, [...to.waits, drag.ref], `Linked: ${to.title} waits for ${b.title}.`);
      }
      return;
    }
    const to = dragged(b, drag.mode, drag.days);
    if (to.start !== b.start || to.end !== b.end) setDates(b, to);
  }

  const dragProps = (b: Bar, mode: Mode) => ({ onPointerDown: (e: Pointer<HTMLElement>) => down(e, b, mode), onPointerMove: move, onPointerUp: up, onPointerCancel: () => setDrag(null) });

  const months: { at: number; label: string }[] = [];
  const weeks: number[] = [];
  for (let d = first; d <= last; d++) {
    const at = new Date(d * 86_400_000);
    if (at.getUTCDate() === 1 || d === first) months.push({ at: d, label: at.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC", ...((at.getUTCMonth() === 0 || d === first) && { year: "numeric" }) }) });
    if (at.getUTCDay() === 1) weeks.push(d);
  }
  // The first, partial month gives way when the next one starts too close to it.
  if (months.length > 1 && (months[1].at - months[0].at) * w < 64) months.shift();

  const undated = bars.filter((b) => !b.end && b.status !== "done" && (!app || b.app === app));
  const isLive = (b: Bar) => b.kind === "date" || (plans[b.collection].find((r) => r.id === b.id) as { focus?: string } | undefined)?.focus === "live";
  const sel = picked ? byRef.get(picked) : undefined;
  const tip = drag && drag.moved ? byRef.get(drag.ref) : undefined;
  const label = "sticky left-0 z-20 w-40 shrink-0 border-r sm:w-72";

  /** How long a set of items runs, as a thin line, for a row that stands for them. */
  const rollUp = (key: string, items: Bar[], i: number) => {
    const all = items.flatMap((b) => span(view(b)) ?? []);
    if (!all.length) return null;
    const from = Math.min(...all);
    return <span key={`${key}/all`} aria-hidden className="absolute h-1 rounded-full" style={{ top: i * ROW + ROW / 2 - 2, left: (from - first) * w, width: Math.max((Math.max(...all) - from + 1) * w, 8), background: "var(--d-ink-3)" }} />;
  };
  const nameRow = (bar: Bar, deep: boolean) => (
    <button key={bar.ref} type="button" data-ref={bar.ref} onClick={(e) => open(bar.ref, e.currentTarget)} className={`flex w-full items-center border-b pr-2 text-left text-xs sm:text-[13px] ${deep ? "pl-8 sm:pl-14" : "pl-7 sm:pl-9"}`} style={{ height: ROW, borderColor: "var(--d-line)", color: bar.ref === picked || !deep ? "#fff" : "var(--d-ink-2)", background: bar.ref === picked ? "var(--d-card-2)" : undefined }}>
      <span className="line-clamp-2 break-words leading-tight">{bar.title}</span>
    </button>
  );
  const barAt = (b: Bar, i: number) => {
    const at = box(b);
    const v = view(b);
    const on = picked === b.ref;
    const ink = { opacity: b.status === "done" ? 0.45 : 1, background: COLOR[b.kind] };
    const handles = b.kind !== "date";
    return (
      <div key={b.ref} className="group absolute" style={{ top: i * ROW, height: ROW, left: at.left, width: at.width, zIndex: on || drag?.ref === b.ref ? 10 : 1 }}>
        <button
          type="button"
          data-ref={b.ref}
          title={`${KIND[b.kind]}: ${b.title}\n${v.start && v.start !== v.end ? `${day(v.start)} to ` : ""}${day(v.end)}`}
          aria-label={`${b.title}, ${KIND[b.kind].toLowerCase()}, ${v.start && v.start !== v.end ? `${day(v.start)} to ` : ""}${day(v.end)}`}
          {...dragProps(b, "move")}
          onClick={(e) => {
            if (!wasDrag.current) open(b.ref, e.currentTarget);
            wasDrag.current = false;
          }}
          className="absolute inset-0 cursor-grab select-none active:cursor-grabbing"
          style={{ touchAction: on ? "none" : "auto" }}
        >
          {b.kind === "date" ? (
            <span className="absolute left-0.5 top-[17px] size-3.5 rotate-45 rounded-[2px]" style={{ ...ink, outline: on ? "2px solid #fff" : undefined, outlineOffset: 2 }} />
          ) : (
            <span className="absolute inset-x-0 top-3.5 h-5 rounded-[4px]" style={{ ...ink, outline: on ? "2px solid #fff" : undefined, outlineOffset: 1 }} />
          )}
        </button>
        {handles ? (["start", "end"] as const).map((m) => (
          <span key={m} data-handle={m} {...dragProps(b, m)} className={`absolute top-2 grid h-8 w-6 cursor-ew-resize place-items-center sm:w-3.5 ${m === "start" ? "right-full" : "left-full"} ${on ? "" : "opacity-0 group-hover:opacity-100 max-lg:pointer-events-none"}`} style={{ touchAction: "none" }}>
            <span className="h-5 w-1.5 rounded-full" style={{ background: "#fff" }} />
          </span>
        )) : null}
        <span data-handle="link" title="Drag to what has to wait for this" {...dragProps(b, "link")} className={`absolute top-2 grid h-8 w-7 cursor-crosshair place-items-center ${handles ? "left-[calc(100%+24px)] sm:left-[calc(100%+14px)]" : "left-full"} ${on ? "" : "opacity-0 group-hover:opacity-100 max-lg:pointer-events-none"}`} style={{ touchAction: "none", color: "#fff" }}>
          <span className="grid size-6 place-items-center rounded-full" style={{ background: "var(--d-card-2)", border: "1px solid var(--d-ink-3)" }}><Link2 className="size-3.5" /></span>
        </span>
      </div>
    );
  };

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select
          aria-label="App on the timeline"
          value={app}
          onChange={(e) => {
            setApp(e.target.value);
            if (e.target.value) setOpened([...new Set([...opened, e.target.value])]);
          }} className={select} style={fieldStyle}>
          <option value="">All apps</option>
          {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <button type="button" aria-label="Zoom out" className={`${btn} !px-3`} style={outline} disabled={zoom === 0} onClick={() => zoomTo(zoom - 1)}><Minus className="size-4" /></button>
          <button type="button" aria-label="Zoom in" className={`${btn} !px-3`} style={outline} disabled={zoom === ZOOM.length - 1} onClick={() => zoomTo(zoom + 1)}><Plus className="size-4" /></button>
        </div>
        <button type="button" className={btn} style={outline} onClick={() => scroller.current?.scrollTo({ left: (toDay(today) - first - 7) * w })}>Today</button>
        <button type="button" className={btn} style={outline} disabled={!canUndo} title="Ctrl+Z" onClick={() => back("undo")}><Undo2 className="size-4" /> Undo</button>
        <button type="button" className={btn} style={outline} disabled={!canRedo} title="Ctrl+Y" onClick={() => back("redo")}><Redo2 className="size-4" /> Redo</button>
        <button type="button" className={btn} style={solid} onClick={(e) => { opener.current = e.currentTarget; setPicked(null); setAdding(app || "hub"); }}><Plus className="size-4" /> Add</button>
        <label className="flex min-h-10 items-center gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}><input type="checkbox" className="size-4" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} /> Marketing work</label>
        <label className="flex min-h-10 items-center gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}><input type="checkbox" className="size-4" checked={done} onChange={(e) => setDone(e.target.checked)} /> Done</label>
<button type="button" className={btn} style={outline} disabled={everything.every(isOpen)} onClick={() => setOpened(everything)}>Expand all</button>
        <button type="button" className={btn} style={outline} disabled={!opened.length} onClick={() => { setFollow(null); setOpened([]); }}>Collapse all</button>
        {note}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "var(--d-ink-2)" }}>
        {(Object.keys(KIND) as Bar["kind"][]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden className={k === "date" ? "size-2.5 rotate-45 rounded-[2px]" : "h-2.5 w-4 rounded-[3px]"} style={{ background: COLOR[k] }} />{KIND[k]}</span>
        ))}
        {clashes.length ? <span role="status" className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4" style={{ background: "var(--d-bad)" }} />{clashes.length} {clashes.length === 1 ? "item starts" : "items start"} before something it waits for is finished</span> : null}
      </div>

      <div ref={scroller} className="relative max-h-[75dvh] overflow-auto rounded-xl border" style={{ borderColor: "var(--d-line)" }}>
        <div style={{ width: "max-content" }}>
          <div className="sticky top-0 z-30 flex" style={{ height: HEAD, background: "var(--d-card-2)" }}>
            <div className={`${label} z-40`} style={{ background: "var(--d-card-2)", borderColor: "var(--d-line)" }} />
            <div className="relative" style={{ width }}>
              {months.map((m) => <span key={m.at} className="absolute top-1.5 whitespace-nowrap pl-1.5 text-xs font-medium" style={{ left: (m.at - first) * w, color: "var(--d-ink-2)" }}>{m.label}</span>)}
              {w >= 4 ? weeks.map((d) => <span key={d} className="absolute bottom-1 text-[11px] tabular-nums" style={{ left: (d - first) * w + 4, color: "var(--d-ink-3)" }}>{new Date(d * 86_400_000).getUTCDate()}</span>) : null}
            </div>
          </div>
          <div className="flex">
            <div data-names className={label} style={{ background: "var(--d-card)", borderColor: "var(--d-line)" }}>
              {rows.map((r) =>
                "lane" in r ? (
                  <div key={r.lane.id} className="flex items-center border-b" style={{ height: ROW, borderColor: "var(--d-line)", background: "var(--d-card-2)" }}>
                    <Fold open={isOpen(r.lane.id)} onClick={() => toggle(r.lane.id)} name={r.lane.name} strong items={r.lane.milestones.flatMap((m) => m.items)} today={today} />
                    <button type="button" aria-label={`Add to ${r.lane.name}`} onClick={(e) => { opener.current = e.currentTarget; setPicked(null); setAdding(r.lane.id); }} className="grid h-full w-9 shrink-0 place-items-center" style={{ color: "var(--d-ink-2)" }}><Plus className="size-4" /></button>
                  </div>
                ) : "group" in r && r.group.items.length ? (
                  <div key={r.group.id} data-ref={r.group.bar?.ref} className="flex items-center border-b pl-2 sm:pl-4" style={{ height: ROW, borderColor: "var(--d-line)" }}>
                    <Fold open={isOpen(r.group.id)} onClick={() => toggle(r.group.id)} name={r.group.title} items={r.group.items} today={today} />
                  </div>
                ) : (
                  nameRow("bar" in r ? r.bar : r.group.bar!, "bar" in r)
                ),
              )}
            </div>
            <div className="relative" style={{ width, height: rows.length * ROW }}>
              {rows.map((r, i) => <div key={i} aria-hidden className="absolute inset-x-0 border-b" style={{ top: i * ROW, height: ROW, borderColor: "var(--d-line)", background: "lane" in r ? "var(--d-card-2)" : ((ref) => ref && (ref === picked || (drag?.mode === "link" && drag.over === ref && canLink(drag.ref, drag.over))))("bar" in r ? r.bar.ref : r.group.bar?.ref) ? "rgba(255,255,255,0.05)" : undefined }} />)}
              {months.map((m) => <div key={m.at} aria-hidden className="absolute inset-y-0 w-px" style={{ left: (m.at - first) * w, background: "var(--d-line)" }} />)}
              <div aria-hidden className="absolute inset-y-0 w-0.5" style={{ left: (toDay(today) - first + 0.5) * w - 1, background: "rgba(255,255,255,0.45)" }} />
              <svg aria-hidden className="pointer-events-none absolute inset-0" width={width} height={rows.length * ROW}>
                {shown.flatMap((b) =>
                  b.waits.map((ref) => {
                    const from = byRef.get(ref);
                    const i = rowOf.get(ref);
                    const j = rowOf.get(b.ref);
                    if (!from || i === undefined || j === undefined) return null;
                    const a = box(from);
                    const x1 = a.left + a.width;
                    const x2 = box(b).left - 2;
                    const y1 = i * ROW + ROW / 2;
                    const y2 = j * ROW + ROW / 2;
                    const mid = y2 > y1 ? y2 - ROW / 2 : y2 + ROW / 2;
                    const d = x2 - x1 >= 16 ? `M${x1} ${y1}H${x2 - 8}V${y2}H${x2}` : `M${x1} ${y1}h8V${mid}H${x2 - 8}V${y2}H${x2}`;
                    const color = clash(view(b), view(from)) ? "var(--d-bad)" : "#8c8b84";
                    const strong = picked === b.ref || picked === ref;
                    return (
                      <g key={`${ref}>${b.ref}`} stroke={color} fill="none" strokeWidth={strong ? 2.5 : 1.5} strokeLinejoin="round">
                        <path d={d} />
                        <path d={`M${x2 - 6} ${y2 - 4}L${x2} ${y2}L${x2 - 6} ${y2 + 4}`} />
                      </g>
                    );
                  }),
                )}
              </svg>
              {rows.flatMap((r, i) => {
                if ("bar" in r) return [barAt(r.bar, i)];
                if ("group" in r) return [...(r.group.items.length ? [rollUp(r.group.id, r.group.items, i)] : []), ...(r.group.bar ? [barAt(r.group.bar, i)] : [])];
                // An app's own line: its stages as thin bars, its key dates by name. Once open, each has its own line.
                if (isOpen(r.lane.id)) return [];
                const own = r.lane.milestones.flatMap((m) => m.bar ?? []);
                const dates = own.filter((b) => b.kind === "date");
                return [
                  ...(own.length ? own.filter((b) => b.kind === "stage").map((b) => <span key={b.ref} aria-hidden title={b.title} className="absolute h-1 rounded-full" style={{ top: i * ROW + ROW - 9, left: box(b).left, width: box(b).width - 2, background: COLOR.stage }} />) : [rollUp(r.lane.id, r.lane.milestones.flatMap((m) => m.items), i)]),
                  ...dates.map((b, n) => {
                    const left = box(b).left + 24;
                    const room = (dates[n + 1] ? box(dates[n + 1]).left : Infinity) - left - 6;
                    const text = `${b.part === "safe" ? "Safe" : "Charge"} ${day(view(b).end).replace(/ \d{4}$/, "")}`;
                    return room > 34 && picked !== b.ref ? <span key={`${b.ref}/name`} aria-hidden className="pointer-events-none absolute overflow-hidden whitespace-nowrap text-xs" style={{ top: i * ROW + 14, left, maxWidth: room, color: "var(--d-ink)" }}>{room > 76 ? text : text.replace(/^\w+ /, "")}</span> : null;
                  }),
                  ...dates.map((b) => barAt(b, i)),
                ];
              })}
            </div>
          </div>
        </div>
      </div>
      {tip ? (
        <p className="pointer-events-none fixed z-50 max-w-64 -translate-x-1/2 rounded-lg px-2.5 py-1.5 text-xs font-medium" style={{ left: Math.max(100, drag!.px), top: Math.max(8, drag!.py - 56), background: "#fff", color: "#0c0c0e" }}>
          {drag!.mode === "link"
            ? canLink(drag!.ref, drag!.over) ? `${byRef.get(drag!.over)!.title} waits for this` : drag!.over && drag!.over !== drag!.ref ? "These two can't be linked" : "Drop on what has to wait for this"
            : (({ start, end }) => (start && start !== end ? `${day(start)} to ${day(end)}` : day(end)))(view(tip))}
        </p>
      ) : null}

      {undated.length ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span style={soft}>No dates yet:</span>
          {undated.filter(isLive).map((b) => <button key={b.ref} type="button" onClick={(e) => open(b.ref, e.currentTarget)} className="min-h-10 max-w-full truncate rounded-full border px-3 text-left text-xs" style={{ borderColor: "var(--d-line)", color: "var(--d-ink-2)" }}>{b.kind === "date" ? `${appName(b.app)}: ${b.title}` : b.title}</button>)}
          <select aria-label="Put something else on the timeline" value="" onChange={(e) => e.target.value && open(e.target.value, e.currentTarget)} className={`${select} max-w-full`} style={fieldStyle}>
            <option value="">Add an existing task or ticket…</option>
            <Choices bars={undated.filter((b) => !isLive(b))} apps={apps} />
          </select>
        </div>
      ) : null}

      {sel ? (
        <Panel title={`${KIND[sel.kind]} · ${appName(sel.app)}`} onClose={close}>
          <EditBar
            key={[sel.ref, sel.title, sel.start, sel.end, sel.status, sel.owner].join("|")}
            b={sel}
            apps={apps}
            onSave={(patch) => save(sel, patch, `Saved: ${sel.title}.`)}
            biz={bizOf(sel)}
          />
          <Links
            title="Waits for"
            hint="Nothing. It can start any time."
            bars={sel.waits.flatMap((r) => byRef.get(r) ?? [])}
            choices={bars.filter((x) => (x.end || x.kind !== "ticket" || isLive(x)) && x.status !== "done" && canLink(x.ref, sel.ref))}
            apps={apps}
            late={(x) => clash(sel, x)}
            onAdd={(ref) => setWaits(sel, [...sel.waits, ref], "Linked.")}
            onRemove={(ref) => setWaits(sel, sel.waits.filter((x) => x !== ref), "Link removed.")}
          />
          {(() => {
            const late = sel.waits.flatMap((r) => byRef.get(r) ?? []).filter((x) => clash(sel, x));
            if (!late.length) return null;
            const free = Math.max(...late.map((x) => span(x)![1])) + (sel.kind === "date" || !sel.start ? 0 : 1);
            const [s, e] = span(sel)!;
            return <button type="button" className={`${btn} mt-3`} style={outline} onClick={() => setDates(sel, { start: sel.start && toIso(free), end: toIso(e + free - s) })}>Move it to {day(toIso(free))}, after what it waits for</button>;
          })()}
          <Links
            title="Has to wait for this"
            hint="Nothing."
            bars={bars.filter((x) => x.waits.includes(sel.ref))}
            choices={bars.filter((x) => (x.end || x.kind !== "ticket" || isLive(x)) && x.status !== "done" && canLink(sel.ref, x.ref))}
            apps={apps}
            late={(x) => clash(x, sel)}
            onAdd={(ref) => setWaits(byRef.get(ref)!, [...byRef.get(ref)!.waits, sel.ref], "Linked.")}
            onRemove={(ref) => setWaits(byRef.get(ref)!, byRef.get(ref)!.waits.filter((x) => x !== sel.ref), "Link removed.")}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3 text-sm" style={{ borderColor: "var(--d-line)" }}>
            {sel.kind === "task" || sel.kind === "stage" ? (
              <button type="button" className={btn} style={{ border: "1px solid var(--d-bad)", color: "#fff" }} onClick={() => {
                commit({ collection: sel.collection, id: sel.id, patch: sel.kind === "task" ? { removed: true } : { stages: stagesOf(bizOf(sel)!).filter((s) => s.id !== sel.part) } }, `Deleted: ${sel.title}. Undo brings it back.`);
                close();
              }}>Delete</button>
            ) : sel.end ? (
              <button type="button" className={btn} style={outline} onClick={() => { setDates(sel, { start: "", end: "" }); close(); }}>{sel.kind === "date" ? "Clear the date" : "Take off the timeline"}</button>
            ) : null}
            {sel.kind === "ticket" ? <Link href={`/dashboard/tickets/${ticketNumber(sel.id)}`} className="underline underline-offset-2" style={{ color: "var(--d-ink-2)" }}>Open {ticketNumber(sel.id)}</Link> : null}
          </div>
        </Panel>
      ) : adding ? (
        <Panel title="Add to the timeline" onClose={close}>
          <AddBar
            key={adding}
            app={adding}
            apps={apps}
            today={today}
            onAdd={async (x) => {
              if (x.kind === "task") {
                const ref = await add({ title: x.title, biz: x.app, owner: x.owner, start: x.start, due: x.end, focus: "live" }, `Added: ${x.title}.`);
                if (!ref) return;
                close();
                setFollow(ref);
                return;
              }
              const b = plans.businesses.find((y) => y.id === x.app)!;
              const old = stagesOf(b);
              const id = `s${Math.max(0, ...old.map((s) => Number(/^s(\d+)$/.exec(s.id)?.[1] ?? 0))) + 1}`;
              commit({ collection: "businesses", id: b.id, patch: { stages: [...old, { id, title: x.title, start: x.start || x.end, end: x.end }] } }, `Added: ${x.title}.`);
              close();
              setFollow(`businesses/${b.id}/${id}`);
            }}
          />
        </Panel>
      ) : null}
    </div>
  );
}

/** The name of an app or milestone, where it stands, and the arrow that opens it. */
function Fold({ open, onClick, name, items, today, strong = false }: { open: boolean; onClick: () => void; name: string; items: Bar[]; today: string; strong?: boolean }) {
  const { total, done, late } = standing(items, today);
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <button type="button" aria-expanded={open} onClick={onClick} className={`flex h-full min-w-0 flex-1 items-center gap-1 pl-2 text-left text-xs sm:text-[13px] ${strong ? "font-semibold sm:text-sm" : ""}`} style={{ color: "#fff" }}>
      <Arrow className="size-4 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate">{name}</span>
        <span className="block truncate text-[11px] font-normal" style={soft}>{total ? `${done} of ${total} done` : "No dated tasks"}{late ? <span style={{ color: "#ff9a8a" }}> · {late} late</span> : null}</span>
      </span>
    </button>
  );
}

function Choices({ bars, apps }: { bars: Bar[]; apps: { id: string; name: string }[] }) {
  return apps.map((a) => {
    const own = bars.filter((b) => b.app === a.id);
    return own.length ? <optgroup key={a.id} label={a.name}>{own.map((b) => <option key={b.ref} value={b.ref}>{b.kind === "ticket" ? `${ticketNumber(b.id)} ` : ""}{b.title}</option>)}</optgroup> : null;
  });
}

/** A sheet at the foot of the screen on a phone, a card in the corner on a computer. The chart stays usable behind it. */
function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <section role="dialog" aria-label={title} className="fixed inset-x-0 bottom-0 z-40 max-h-[55dvh] overflow-y-auto rounded-t-2xl border p-4 shadow-2xl lg:bottom-6 lg:left-auto lg:right-6 lg:max-h-[80dvh] lg:w-96 lg:rounded-2xl" style={{ background: "var(--d-card)", borderColor: "rgba(255,255,255,0.2)" }}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h4 className="text-xs font-medium" style={soft}>{title}</h4>
        <button type="button" aria-label="Close" onClick={onClose} className="-m-2 grid size-10 place-items-center" style={{ color: "var(--d-ink-2)" }}><X className="size-5" /></button>
      </header>
      {children}
    </section>
  );
}

const dateField = `${field} min-h-10`;
const Labelled = ({ text, children }: { text: string; children: ReactNode }) => <label className="grid gap-1 text-xs" style={{ color: "var(--d-ink-2)" }}>{text}{children}</label>;

function EditBar({ b, biz, apps, onSave }: { b: Bar; biz: ChartPlans["businesses"][number] | undefined; apps: { id: string; name: string }[]; onSave: (patch: ChartEdit["patch"]) => void }) {
  const [v, setV] = useState({ title: b.title, start: b.start, end: b.end, status: b.status, owner: b.owner, app: b.app });
  const wrong = v.start && !v.end ? "Give it an end date too." : v.start && v.start > v.end ? "It ends before it starts." : b.kind === "stage" && !(v.start && v.end) ? "A stage needs both dates." : "";
  const owner = b.kind === "ticket" ? { who: v.owner } : { owner: v.owner };
  const patch = {
    ...((v.start !== b.start || v.end !== b.end || v.title.trim() !== b.title) && withDates(b, v, v.title.trim(), biz)),
    ...(b.kind !== "decision" && b.status && v.status !== b.status && { status: v.status }),
    ...(b.kind !== "decision" && b.owner && v.owner !== b.owner && owner),
    ...(b.kind === "task" && v.app !== b.app && { biz: v.app }),
  } as ChartEdit["patch"];
  const dirty = Object.keys(patch).length > 0;
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (dirty && !wrong) onSave(patch); }}>
      {b.kind === "date" ? <p className="text-sm font-medium" style={{ color: "#fff" }}>{b.title}</p> : <Labelled text="Name"><input required maxLength={300} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={field} style={fieldStyle} /></Labelled>}
      <div className="grid grid-cols-2 gap-3">
        {b.kind === "date" ? null : <Labelled text={b.kind === "stage" ? "Starts" : "Starts, optional"}><input type="date" min="2020-01-01" max="2099-12-31" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} className={dateField} style={{ ...fieldStyle, colorScheme: "dark" }} /></Labelled>}
        <Labelled text={b.kind === "date" ? "Date" : "Ends"}><input type="date" min="2020-01-01" max="2099-12-31" value={v.end} onChange={(e) => setV({ ...v, end: e.target.value })} className={dateField} style={{ ...fieldStyle, colorScheme: "dark" }} /></Labelled>
        {b.status && b.kind !== "decision" ? <Labelled text="Status"><select value={v.status!} onChange={(e) => setV({ ...v, status: e.target.value as Bar["status"] })} className={select} style={fieldStyle}>{Object.entries(b.kind === "ticket" ? STATUS : TASK_STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Labelled> : null}
        {b.owner && b.kind !== "decision" ? <Labelled text="Who"><select value={v.owner!} onChange={(e) => setV({ ...v, owner: e.target.value as Bar["owner"] })} className={select} style={fieldStyle}>{Object.entries(OWNER).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Labelled> : null}
        {b.kind === "task" ? <Labelled text="App"><select value={v.app} onChange={(e) => setV({ ...v, app: e.target.value })} className={select} style={fieldStyle}>{apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Labelled> : null}
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className={btn} style={solid} disabled={!dirty || Boolean(wrong) || !v.title.trim()}>Save</button>
        {wrong ? <span role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{wrong}</span> : null}
      </div>
    </form>
  );
}

function Links({ title, hint, bars, choices, apps, late, onAdd, onRemove }: { title: string; hint: string; bars: Bar[]; choices: Bar[]; apps: { id: string; name: string }[]; late: (b: Bar) => boolean; onAdd: (ref: string) => void; onRemove: (ref: string) => void }) {
  const name = (b: Bar) => (b.kind === "date" ? `${apps.find((a) => a.id === b.app)?.name}: ${b.title}` : b.title);
  return (
    <div className="mt-4 text-sm">
      <h5 className="text-xs font-medium" style={{ color: "var(--d-ink-2)" }}>{title}</h5>
      {bars.length ? (
        <ul className="mt-1">
          {bars.map((b) => (
            <li key={b.ref} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words" style={{ color: "#fff" }}>{name(b)}{late(b) ? <span style={{ color: "#ff9a8a" }}> · dates overlap</span> : null}</span>
              <button type="button" aria-label={`Remove link: ${name(b)}`} onClick={() => onRemove(b.ref)} className="grid size-10 shrink-0 place-items-center" style={{ color: "var(--d-ink-2)" }}><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-xs" style={soft}>{hint}</p>}
      <select aria-label={`${title}: add`} value="" onChange={(e) => e.target.value && onAdd(e.target.value)} className={`${select} mt-1.5 w-full`} style={fieldStyle}>
        <option value="">Add a link…</option>
        <Choices bars={choices} apps={apps} />
      </select>
    </div>
  );
}

type NewBar = { kind: "task" | "stage"; title: string; app: string; owner: string; start: string; end: string };
function AddBar({ app, apps, today, onAdd }: { app: string; apps: { id: string; name: string }[]; today: string; onAdd: (x: NewBar) => Promise<void> }) {
  const [v, setV] = useState<NewBar>({ kind: "task", title: "", app, owner: "you", start: today, end: toIso(toDay(today) + 7) });
  const [busy, setBusy] = useState(false);
  const stage = v.kind === "stage";
  const wrong = v.start && v.start > v.end ? "It ends before it starts." : "";
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (wrong || busy) return; setBusy(true); await onAdd({ ...v, title: v.title.trim() }); setBusy(false); }}>
      <Labelled text="Name"><input required autoFocus maxLength={300} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={field} style={fieldStyle} /></Labelled>
      <div className="grid grid-cols-2 gap-3">
        <Labelled text="App"><select value={v.app} onChange={(e) => setV({ ...v, app: e.target.value, kind: e.target.value === "hub" ? "task" : v.kind })} className={select} style={fieldStyle}>{apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Labelled>
        <Labelled text="Kind"><select value={v.kind} disabled={v.app === "hub"} onChange={(e) => setV({ ...v, kind: e.target.value as NewBar["kind"] })} className={select} style={fieldStyle}><option value="task">Task</option><option value="stage">Stage</option></select></Labelled>
        <Labelled text={stage ? "Starts" : "Starts, optional"}><input type="date" required={stage} min="2020-01-01" max="2099-12-31" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} className={dateField} style={{ ...fieldStyle, colorScheme: "dark" }} /></Labelled>
        <Labelled text="Ends"><input type="date" required min="2020-01-01" max="2099-12-31" value={v.end} onChange={(e) => setV({ ...v, end: e.target.value })} className={dateField} style={{ ...fieldStyle, colorScheme: "dark" }} /></Labelled>
        {stage ? null : <Labelled text="Who"><select value={v.owner} onChange={(e) => setV({ ...v, owner: e.target.value })} className={select} style={fieldStyle}>{Object.entries(OWNER).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Labelled>}
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className={btn} style={solid} disabled={busy || !v.title.trim() || !v.end || Boolean(wrong)}>Add</button>
        {wrong ? <span role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{wrong}</span> : null}
      </div>
    </form>
  );
}
