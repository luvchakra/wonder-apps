"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Check, ChevronDown, ListFilter, X } from "lucide-react";
import { btn, field, fieldStyle, outline, soft, solid, useSave } from "@/components/dashboard/plans/client";
import type { RecordOf } from "@/lib/plans/schema";
import { openBlockersOf } from "@/lib/plans/ticket-links";
import { COLUMNS, filterTickets, inStatus, inWords, parseView, QUICK, sortView, toggle, viewQuery, without, type Column, type View } from "@/lib/plans/ticket-lists";
import { commentsOf, isCustomer, OWNER, PRIORITY, priorityOf, severityOf, ticketNumber, TYPE, type Ticket } from "@/lib/plans/tickets";
import { day, StatusOf } from "./client";

type App = { id: string; name: string };
type Saved = RecordOf<"lists">;

/** Rows shown before "Show all". */
const FIRST = 15;
const ink2 = { color: "var(--d-ink-2)" };
const pill = "inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm tabular-nums";
const quiet = { background: "var(--d-card-2)", color: "var(--d-ink-2)" };

/**
 * The list. Its filters and order live in the address, so coming back from a ticket keeps them;
 * the search words don't, because they can quote a ticket. `only` shows one app alone; a ticket's
 * blockers may still be another app's.
 */
export function TicketList({ tickets, apps, only, lists, today, said }: { tickets: Ticket[]; apps: App[]; only?: string; lists: Saved[]; today: string; /** The start of what each customer wrote, by ticket */ said: Record<string, string> }) {
  const router = useRouter();
  const inBar = useSearchParams().toString();
  // The address follows a moment after each press, so the list keeps its own copy and only takes over
  // an address it didn't write itself: a link in the summary above, or the browser's Back.
  const [here, setHere] = useState({ at: inBar, seen: inBar, mine: [] as string[] });
  if (inBar !== here.seen) {
    const i = here.mine.indexOf(inBar);
    setHere(i < 0 ? { at: inBar, seen: inBar, mine: [] } : { ...here, seen: inBar, mine: here.mine.slice(i + 1) });
  }
  const params = new URLSearchParams(here.at);
  const ctx = { apps, today };
  const listId = params.get("list");
  const open = lists.find((l) => l.id === listId);
  const [q, setQ] = useState(open?.q ?? "");
  const [all, setAll] = useState(false);

  const read = parseView(params, ctx);
  const view: View = only ? { ...read, picked: { ...read.picked, apps: [] } } : read;
  /** The same view as it is matched: an app's own tab always means that app. */
  const matched: View = only ? { ...view, picked: { ...view.picked, apps: [only] } } : view;
  const address = (v: View, list?: string | null) => [only && `app=${only}`, viewQuery(v), list && `list=${list}`].filter(Boolean).join("&");
  const go = (v: View, list: string | null = listId) => {
    const next = address(v, list);
    const at = new URLSearchParams(next).toString();
    setHere((h) => ({ ...h, at, mine: at === h.at ? h.mine : [...h.mine, at] }));
    window.history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
  };
  const query = address(view);

  const rows = sortView(filterTickets(tickets, matched, q, ctx), view.sort, ctx);
  const shown = all ? rows : rows.slice(0, FIRST);
  const beforeStatus = filterTickets(tickets, matched, q, ctx, "status");
  const columns = COLUMNS.filter((c) => !(only && c.key === "apps"));
  const words = inWords(view, ctx);
  const name = (id: string) => apps.find((a) => a.id === id)?.name ?? id;
  const controls = (c: Column) => <Controls col={c} view={view} go={go} q={q} setQ={setQ} ctx={ctx} count={(value) => filterTickets(tickets, { ...matched, picked: { ...matched.picked, [c.key]: [value] } }, q, ctx).length} />;
  const customers = view.picked.type?.length === 1 && view.picked.type[0] === "customer";
  const narrowed = !!(words.length || q || view.picked.status[0] !== "open");

  function show(l: Saved) {
    const own = new URLSearchParams(l.query);
    const tab = own.get("app") ?? undefined;
    if (tab === only) {
      go(parseView(own, ctx), l.id);
      setQ(l.q);
    } else router.push(`/dashboard/tickets?${l.query ? `${l.query}&` : ""}list=${l.id}#list`);
  }

  return (
    <>
      <SavedLists lists={lists} open={open} current={{ query, q: q.trim() }} show={show} opened={(id) => go(view, id)} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search tickets" placeholder="Search by number or words" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} sm:max-w-xs`} style={fieldStyle} />
        <div role="group" aria-label="Status" className="flex flex-wrap gap-1.5">
          {QUICK.map(([k, label]) => {
            const on = view.picked.status.length === 1 && view.picked.status[0] === k;
            return <button key={k} type="button" aria-pressed={on} onClick={() => go({ ...view, picked: { ...view.picked, status: [k] } })} className={pill} style={on ? solid : quiet}>{label} {beforeStatus.filter((t) => inStatus(t, [k], tickets)).length}</button>;
          })}
          <button type="button" aria-pressed={customers} onClick={() => go({ ...view, picked: { ...view.picked, type: customers ? [] : ["customer"] } })} className={pill} style={customers ? solid : quiet}>From customers {filterTickets(tickets, { ...matched, picked: { ...matched.picked, type: ["customer"] } }, q, ctx).length}</button>
        </div>
      </div>
      <details className="mb-3 rounded-2xl min-[1360px]:hidden" style={{ background: "var(--d-card-2)" }}>
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-medium" style={{ color: "#fff" }}><ListFilter className="size-4" aria-hidden />Filter and sort</summary>
        <div className="px-4 pb-3">
          {columns.map((c) => (
            <details key={c.key} className="border-t" style={{ borderColor: "var(--d-line)" }}>
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm" style={ink2}>{c.label}<Marks col={c} view={view} /></summary>
              <div className="pb-3">{controls(c)}</div>
            </details>
          ))}
        </div>
      </details>
      {narrowed ? (
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filters in use">
          {words.map((w) => <button key={w.key} type="button" aria-label={`Remove: ${w.text}`} onClick={() => go(without(view, w.key))} className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-left text-xs" style={{ border: "1px solid var(--d-line)", color: "var(--d-ink-2)" }}>{w.text}<X className="size-3.5 shrink-0" aria-hidden /></button>)}
          <button type="button" onClick={() => { go(parseView(new URLSearchParams(), ctx), null); setQ(""); }} className="min-h-9 px-2 text-xs underline underline-offset-2" style={ink2}>Clear all</button>
        </div>
      ) : null}
      <table aria-label="Ticket list" className="hidden w-full text-left text-sm min-[1360px]:table" style={ink2}>
        <thead>
          <tr className="text-xs" style={soft}>
            {columns.map((c, i) => (
              <th key={c.key} scope="col" aria-sort={view.sort?.key === c.key ? (view.sort.down ? "descending" : "ascending") : undefined} className="py-1 pr-2 font-medium">
                <HeadMenu label={c.label} marks={<Marks col={c} view={view} />} right={i > columns.length / 2}>{controls(c)}</HeadMenu>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((t) => (
            <tr key={t.id} className="border-t align-top transition-colors hover:bg-white/5" style={{ borderColor: "var(--d-line)" }}>
              <td className="whitespace-nowrap py-3 pr-3 text-xs font-medium tabular-nums">{ticketNumber(t.id)}</td>
              <td className="min-w-48 py-3 pr-3 [overflow-wrap:anywhere]">
                <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}>{t.title}</Link>
                {isCustomer(t) ? <Customer said={said[t.id]} /> : t.next && t.status !== "done" ? <span className="mt-0.5 line-clamp-2 text-xs" style={soft}>Next: {t.next}</span> : null}
                <Blocked t={t} all={tickets} />
                <RemindOn t={t} />
              </td>
              {only ? null : <td className="py-3 pr-3">{name(t.app)}</td>}
              <td className="py-3 pr-3">{t.type ? TYPE[t.type] : "Not set"}</td>
              <td className="py-3 pr-3" style={priorityOf(t) === 0 ? { color: "#fff", fontWeight: 500 } : undefined}>{PRIORITY[priorityOf(t)]}</td>
              <td className="py-3 pr-3" style={t.severity === 0 ? { color: "#fff", fontWeight: 500 } : undefined}>{severityOf(t)}</td>
              <td className="py-3 pr-3"><StatusOf t={t} /></td>
              <td className="py-3 pr-3">{OWNER[t.who]}</td>
              <td className="whitespace-nowrap py-3 pr-3 tabular-nums">{t.due ? day(t.due) : "None"}</td>
              <td className="py-3 pr-3 tabular-nums">{commentsOf(t).length}</td>
              <td className="whitespace-nowrap py-3 tabular-nums">{day(t.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="min-[1360px]:hidden">
        {shown.map((t) => (
          <li key={t.id} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="grid gap-1 py-3">
              <span className="flex items-center justify-between gap-3 text-xs" style={ink2}>
                <span className="font-medium tabular-nums">{ticketNumber(t.id)}</span>
                <StatusOf t={t} />
              </span>
              <span className="text-sm font-medium" style={{ color: "#fff" }}>{t.title}</span>
              {isCustomer(t) ? <Customer said={said[t.id]} /> : null}
              <span className="text-xs" style={soft}>
                {[!only && name(t.app), t.type && TYPE[t.type], `${PRIORITY[priorityOf(t)]} priority`, t.severity !== undefined && `${severityOf(t)} severity`, OWNER[t.who], t.due && `Due ${day(t.due)}`].filter(Boolean).join(" · ")}
              </span>
              <Blocked t={t} all={tickets} />
              <RemindOn t={t} />
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > shown.length ? <button type="button" onClick={() => setAll(true)} className={`${btn} mt-3`} style={outline}>Show all {rows.length}</button> : null}
      {rows.length ? null : <p className="py-3 text-sm" style={soft}>No tickets match.</p>}
    </>
  );
}

/** The mark of a customer ticket, with the start of what the customer wrote. */
function Customer({ said }: { said?: string }) {
  return (
    <span className="mt-0.5 line-clamp-2 text-xs [overflow-wrap:anywhere]" style={soft}>
      <span className="mr-1.5 inline-block rounded-full px-2 py-0.5 font-medium" style={{ border: "1px solid var(--d-line)", color: "#fff" }}>Customer</span>
      {said ? `“${said}${said.length === 160 ? "…" : ""}”` : null}
    </span>
  );
}

/** Says on the column itself that it filters or sorts. */
function Marks({ col, view }: { col: Column; view: View }) {
  const filters = col.key === "number" ? !!view.number : !!view.picked[col.key]?.some((v) => col.key !== "status" || v !== "open");
  const Arrow = view.sort?.down ? ArrowDown : ArrowUp;
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5" style={{ color: "#fff" }}>
      {view.sort?.key === col.key ? <Arrow className="size-3.5" role="img" aria-label="Sorted" /> : null}
      {filters ? <ListFilter className="size-3.5" role="img" aria-label="Filtered" /> : null}
    </span>
  );
}

/** One column's order and filter: in the table's heading on a computer, in "Filter and sort" on a phone. */
function Controls({ col, view, go, q, setQ, ctx, count }: { col: Column; view: View; go: (v: View) => void; q: string; setQ: (q: string) => void; ctx: { apps: App[]; today: string }; count: (value: string) => number }) {
  const row = "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left text-sm font-normal hover:bg-white/5";
  return (
    <>
      {col.ways.map((label, i) => {
        const on = view.sort?.key === col.key && view.sort.down === !!i;
        const Arrow = i ? ArrowDown : ArrowUp;
        return <button key={label} type="button" aria-pressed={on} onClick={() => go({ ...view, sort: on ? null : { key: col.key, down: !!i } })} className={row} style={{ color: on ? "#fff" : "var(--d-ink-2)" }}><Arrow className="size-4 shrink-0" aria-hidden />{label}{on ? <Check className="ml-auto size-4" aria-hidden /> : null}</button>;
      })}
      <div className="mt-1 border-t pt-1" style={{ borderColor: "var(--d-line)" }}>
        {col.choices ? (
          col.choices(ctx).map(([value, label]) => (
            <label key={value} className={`${row} cursor-pointer`} style={ink2}>
              <input type="checkbox" checked={view.picked[col.key]?.includes(value) ?? false} onChange={() => go(toggle(view, col.key, value))} className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">{label}</span>
              <span className="tabular-nums" style={soft}>{count(value)}</span>
            </label>
          ))
        ) : col.key === "number" ? (
          <input type="search" aria-label="Number has" placeholder="Number has, such as ARK-9" maxLength={20} value={view.number} onChange={(e) => go({ ...view, number: e.target.value })} className={`${field} mt-1 font-normal`} style={fieldStyle} />
        ) : (
          <input type="search" aria-label="Ticket has these words" placeholder="Has these words" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} mt-1 font-normal`} style={fieldStyle} />
        )}
      </div>
    </>
  );
}

/** A table heading that opens its column's controls. Escape, or a press anywhere else, closes it. */
function HeadMenu({ label, marks, right, children }: { label: string; marks: ReactNode; right: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-ml-1.5 inline-flex min-h-9 items-center gap-0.5 rounded-lg pl-1.5 pr-0.5 hover:bg-white/5" style={open ? { color: "#fff" } : undefined}>{label}{marks}<ChevronDown className="size-3 shrink-0" aria-hidden /></button>
      {open ? <div role="group" aria-label={`Sort and filter by ${label.toLowerCase()}`} className={`absolute top-full z-20 mt-1 max-h-[70vh] w-64 overflow-y-auto rounded-2xl border p-2 shadow-2xl ${right ? "right-0" : "left-0"}`} style={{ background: "var(--d-card-2)", borderColor: "var(--d-line)" }}>{children}</div> : null}
    </div>
  );
}

/** The named lists: open one, save the filters in use as a new one, and change, rename or delete the open one. */
function SavedLists({ lists, open, current, show, opened }: { lists: Saved[]; open?: Saved; current: { query: string; q: string }; show: (l: Saved) => void; opened: (id: string | null) => void }) {
  const { busy, send, save, note, setMsg } = useSave();
  const [mode, setMode] = useState<"" | "new" | "rename" | "delete">("");
  const [name, setName] = useState("");
  const changed = open && (open.query !== current.query || open.q !== current.q);
  const at = open && { collection: "lists" as const, id: open.id, version: open.version };
  const start = (m: typeof mode, n = "") => { setMode(m); setName(n); setMsg(null); };
  return (
    <div className="mb-3 grid gap-2">
      <div role="group" aria-label="Saved lists" className="flex flex-wrap items-center gap-1.5">
        {lists.map((l) => <button key={l.id} type="button" aria-pressed={l === open} onClick={() => { start(""); show(l); }} className={`${pill} max-w-full break-words text-left`} style={l === open ? solid : { border: "1px solid var(--d-line)", color: "#fff" }}>{l.name}</button>)}
        {mode === "" ? <button type="button" className={pill} style={ink2} onClick={() => start("new")}>+ Save as a list</button> : null}
        {note}
      </div>
      {open && mode === "" ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {changed ? <button type="button" disabled={busy} className="min-h-10 font-medium underline underline-offset-2 disabled:opacity-50" style={{ color: "#fff" }} onClick={() => void save({ ...at!, patch: current }, "Saved.")}>Save changes to “{open.name}”</button> : null}
          <button type="button" disabled={busy} className="min-h-10 underline underline-offset-2 disabled:opacity-50" style={ink2} onClick={() => start("rename", open.name)}>Rename</button>
          <button type="button" disabled={busy} className="min-h-10 underline underline-offset-2 disabled:opacity-50" style={ink2} onClick={() => start("delete")}>Delete</button>
        </div>
      ) : null}
      {open && mode === "delete" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm" style={ink2}>
          <span>Delete the list “{open.name}”? No ticket changes.</span>
          <button type="button" className={btn} style={solid} disabled={busy} onClick={async () => { if (await save({ ...at!, patch: { removed: true } }, "Deleted.")) { opened(null); setMode(""); } }}>Delete list</button>
          <button type="button" className={btn} style={ink2} onClick={() => start("")}>Cancel</button>
        </div>
      ) : null}
      {mode === "new" || (open && mode === "rename") ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const wanted = name.trim();
            if (lists.some((l) => l.name.toLowerCase() === wanted.toLowerCase() && (mode === "new" || l !== open))) return setMsg({ ok: false, text: "There is already a list with that name." });
            if (mode === "rename") {
              if (await save({ ...at!, patch: { name: wanted } }, "Renamed.")) setMode("");
              return;
            }
            const r = await send({ action: "list", list: { name: wanted, ...current } }, "Saved.");
            if (!r?.id) return;
            opened(r.id);
            setMode("");
          }}
        >
          <input autoFocus required aria-label="Name of the list" placeholder="Name, such as Urgent for me" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={`${field} sm:max-w-xs`} style={fieldStyle} />
          <button type="submit" className={btn} style={solid} disabled={busy || !name.trim()}>{mode === "rename" ? "Rename" : "Save list"}</button>
          <button type="button" className={btn} style={ink2} onClick={() => start("")}>Cancel</button>
        </form>
      ) : null}
    </div>
  );
}

const Blocked = ({ t, all }: { t: Ticket; all: Ticket[] }) => {
  const by = openBlockersOf(t, all);
  return by.length ? <span className="mt-0.5 block text-xs" style={ink2}>Blocked by {by.map((b) => ticketNumber(b.id)).join(", ")}</span> : null;
};

const RemindOn = ({ t }: { t: Ticket }) => (t.remind && t.status !== "done" ? <span className="mt-0.5 block text-xs" style={ink2}>Reminder on {day(t.remind)}</span> : null);
