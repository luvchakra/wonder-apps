"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, X } from "lucide-react";
import { btn, field, fieldStyle, outline, soft, solid, useRecord, useSave } from "@/components/dashboard/plans/client";
import { IMAGE_TYPES, MAX_IMAGE } from "@/lib/plans/schema";
import { blockedByThis, blockersOf, openBlockersOf, relatedTo } from "@/lib/plans/ticket-links";
import { STANDS, standOf } from "@/lib/plans/ticket-summary";
import { commentsOf, DEPENDS, historyOf, OWNER, PRIORITY, priorityOf, SEVERITY, severityOf, SORTS, sortTickets, STATUS, statusText, ticketNumber, ticketText, TYPE, type Activity, type Sort, type Ticket } from "@/lib/plans/tickets";

type App = { id: string; name: string };
type Status = keyof typeof STATUS;

export const select = "h-10 rounded-xl border px-2 text-sm";
/* Marks, never text colours: the word beside each dot carries the meaning. */
const DOT: Record<Status, string> = { todo: "#8c8b84", doing: "#5b9dff", waiting: "#fab219", you: "#ff9f43", lawyer: "#b18cff", accountant: "#e07ad0", company: "#3fc1c9", customer: "#c9b458", check: "#8fa8c8", done: "#0ca30c" };
export const Dot = ({ status }: { status: Status }) => <span className="size-2 shrink-0 rounded-full" style={{ background: DOT[status] }} aria-hidden />;

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const options = (o: Record<string, string> | readonly string[]) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);

/* "active" is open without the parked ones. */
const FILTERS = [["open", "Open"], ["active", "Not parked"], ["todo", STANDS.todo], ["doing", STANDS.doing], ["waiting", STANDS.waiting], ...Object.entries(DEPENDS), ["blocked", "Blocked"], ["parked", STANDS.parked], ["done", STANDS.done], ["all", "All"]] as const;
const inFilter = (t: Ticket, f: string, all: Ticket[]) => (f === "all" ? true : f === "blocked" ? openBlockersOf(t, all).length > 0 : f === "open" ? t.status !== "done" : f === "active" ? t.status !== "done" && !t.parked : standOf(t) === f);

/** The list. Filters and order live in the address, so coming back from a ticket keeps them; the search text doesn't, because it can quote a ticket. */
/** Rows shown before "Show all". */
const FIRST = 15;

export function TicketList({ tickets, apps, only }: { tickets: Ticket[]; apps: App[]; /** Shows this app alone; its blockers may still be another app's. */ only?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const get = (key: string) => params.get(key) ?? "";
  const status = FILTERS.some(([k]) => k === get("status")) ? get("status") : "open";
  const sort = (Object.hasOwn(SORTS, get("sort")) ? get("sort") : "priority") as Sort;
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  const name = (id: string) => apps.find((a) => a.id === id)?.name ?? id;
  const needle = q.trim().toLowerCase();
  const found = tickets.filter(
    (t) =>
      (!(only ?? get("app")) || t.app === (only ?? get("app"))) &&
      (!get("owner") || t.who === get("owner") || (t.who === "both" && ["you", "claude"].includes(get("owner")))) &&
      (!get("priority") || String(priorityOf(t)) === get("priority")) &&
      (!get("severity") || String(t.severity) === get("severity")) &&
      (!needle || [t.id, t.title, t.next, t.fix, t.why, t.area].join(" ").toLowerCase().includes(needle)),
  );
  const rows = sortTickets(found.filter((t) => inFilter(t, status, tickets)), sort);
  const shown = all ? rows : rows.slice(0, FIRST);
  const pick = (key: string, label: string, all: string, choices: ReactNode) => (
    <select aria-label={label} value={get(key)} onChange={(e) => put(key, e.target.value)} className={select} style={fieldStyle}>
      <option value="">{all}</option>
      {choices}
    </select>
  );
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search tickets" placeholder="Search by number or words" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        {only ? null : (
          <select aria-label="App" value={get("app")} onChange={(e) => router.push(e.target.value ? `/dashboard/tickets?app=${e.target.value}` : "/dashboard/tickets")} className={select} style={fieldStyle}>
            <option value="">All apps</option>
            {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
        {pick("owner", "Owner", "All owners", options(OWNER))}
        {pick("priority", "Priority", "All priorities", options(PRIORITY))}
        {pick("severity", "Severity", "All severities", options(SEVERITY))}
        <select aria-label="Sort by" value={sort} onChange={(e) => put("sort", e.target.value === "priority" ? "" : e.target.value)} className={select} style={fieldStyle}>
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>Sort: {v}</option>)}
        </select>
      </div>
      <div role="group" aria-label="Status" className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={status === k} onClick={() => put("status", k === "open" ? "" : k)} className="min-h-10 shrink-0 rounded-full px-3.5 text-sm tabular-nums" style={status === k ? solid : { background: "var(--d-card-2)", color: "var(--d-ink-2)" }}>
            {label} {found.filter((t) => inFilter(t, k, tickets)).length}
          </button>
        ))}
      </div>
      <div className="hidden overflow-x-auto lg:block" role="region" aria-label="Ticket list" tabIndex={0}>
        <table className="w-full min-w-[1040px] text-left text-sm" style={{ color: "var(--d-ink-2)" }}>
          <thead>
            <tr className="text-xs" style={soft}>
              {["Number", "Ticket", "App", "Type", "Priority", "Severity", "Status", "Owner", "Due", "Comments", "Changed"].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((t) => (
              <tr key={t.id} className="border-t align-top transition-colors hover:bg-white/5" style={{ borderColor: "var(--d-line)" }}>
                <td className="whitespace-nowrap py-3 pr-3 text-xs font-medium tabular-nums">{ticketNumber(t.id)}</td>
                <td className="min-w-64 py-3 pr-3">
                  <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}>{t.title}</Link>
                  {t.next && t.status !== "done" ? <span className="mt-0.5 line-clamp-2 text-xs" style={soft}>Next: {t.next}</span> : null}
                  <Blocked t={t} all={tickets} />
                  <RemindOn t={t} />
                </td>
                <td className="py-3 pr-3">{name(t.app)}</td>
                <td className="py-3 pr-3">{t.type ? TYPE[t.type] : "Not set"}</td>
                <td className="py-3 pr-3" style={priorityOf(t) === 0 ? { color: "#fff", fontWeight: 500 } : undefined}>{PRIORITY[priorityOf(t)]}</td>
                <td className="py-3 pr-3" style={t.severity === 0 ? { color: "#fff", fontWeight: 500 } : undefined}>{severityOf(t)}</td>
                <td className="whitespace-nowrap py-3 pr-3"><StatusOf t={t} /></td>
                <td className="py-3 pr-3">{OWNER[t.who]}</td>
                <td className="whitespace-nowrap py-3 pr-3 tabular-nums">{t.due ? day(t.due) : "None"}</td>
                <td className="py-3 pr-3 tabular-nums">{commentsOf(t).length}</td>
                <td className="whitespace-nowrap py-3 tabular-nums">{day(t.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="lg:hidden">
        {shown.map((t) => (
          <li key={t.id} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="grid gap-1 py-3">
              <span className="flex items-center justify-between gap-3 text-xs" style={{ color: "var(--d-ink-2)" }}>
                <span className="font-medium tabular-nums">{ticketNumber(t.id)}</span>
                <StatusOf t={t} />
              </span>
              <span className="text-sm font-medium" style={{ color: "#fff" }}>{t.title}</span>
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

const Blocked = ({ t, all }: { t: Ticket; all: Ticket[] }) => {
  const by = openBlockersOf(t, all);
  return by.length ? <span className="mt-0.5 block text-xs" style={{ color: "var(--d-ink-2)" }}>Blocked by {by.map((b) => ticketNumber(b.id)).join(", ")}</span> : null;
};

const RemindOn = ({ t }: { t: Ticket }) => (t.remind && t.status !== "done" ? <span className="mt-0.5 block text-xs" style={{ color: "var(--d-ink-2)" }}>Reminder on {day(t.remind)}</span> : null);

export const StatusOf = ({ t }: { t: Ticket }) => (
  <span className="inline-flex items-center gap-2 text-xs"><Dot status={t.status} />{statusText(t)}</span>
);

const BLANK = { title: "", type: "bug", pri: 1, severity: 1, who: "claude", next: "", due: "", fix: "", why: "" };

export function NewTicketForm({ apps }: { apps: App[] }) {
  const { busy, send, note } = useSave();
  const [v, setV] = useState({ ...BLANK, app: apps.length === 1 ? apps[0].id : "" });
  const [made, setMade] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const set = (p: Partial<typeof v>) => setV((old) => ({ ...old, ...p }));
  const label = "grid gap-1 text-xs";
  if (!open) return <div><button type="button" className={btn} style={solid} onClick={() => setOpen(true)}>New ticket</button></div>;
  return (
    <form
      aria-label="New ticket"
      className="dash-card grid gap-3 p-5 sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setMade(null);
        const r = await send({ action: "ticket", ticket: v }, "");
        if (!r?.id) return;
        setMade(ticketNumber(r.id));
        setV({ ...BLANK, app: v.app });
      }}
    >
      <label className={label} style={soft}>Title<input required maxLength={300} value={v.title} onChange={(e) => set({ title: e.target.value })} className={field} style={fieldStyle} /></label>
      <div className="flex flex-wrap gap-3">
        <label className={label} style={soft}>App
          <select required value={v.app} onChange={(e) => set({ app: e.target.value })} className={select} style={fieldStyle}>
            <option value="" disabled>Choose an app</option>
            {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label className={label} style={soft}>Type<select value={v.type} onChange={(e) => set({ type: e.target.value })} className={select} style={fieldStyle}>{options(TYPE)}</select></label>
        <label className={label} style={soft}>Priority<select value={v.pri} onChange={(e) => set({ pri: Number(e.target.value) })} className={select} style={fieldStyle}>{options(PRIORITY)}</select></label>
        <label className={label} style={soft}>Severity<select value={v.severity} onChange={(e) => set({ severity: Number(e.target.value) })} className={select} style={fieldStyle}>{options(SEVERITY)}</select></label>
        <label className={label} style={soft}>Owner<select value={v.who} onChange={(e) => set({ who: e.target.value })} className={select} style={fieldStyle}>{options(OWNER)}</select></label>
        <label className={label} style={soft}>Due, optional<input type="date" value={v.due} onChange={(e) => set({ due: e.target.value })} className={select} style={fieldStyle} /></label>
      </div>
      <label className={label} style={soft}>Problem and why it matters<textarea rows={3} maxLength={4000} value={v.why} onChange={(e) => set({ why: e.target.value })} className={field} style={fieldStyle} /></label>
      <label className={label} style={soft}>Next step<textarea rows={2} maxLength={1000} value={v.next} onChange={(e) => set({ next: e.target.value })} className={field} style={fieldStyle} /></label>
      <label className={label} style={soft}>Details, optional<textarea rows={2} maxLength={4000} value={v.fix} onChange={(e) => set({ fix: e.target.value })} className={field} style={fieldStyle} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn} style={solid} disabled={busy || !v.title.trim() || !v.app}>Create ticket</button>
        <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} onClick={() => setOpen(false)}>Close</button>
        {note}
        {made ? <span role="status" className="text-sm" style={{ color: "var(--d-ink-2)" }}>Created <Link href={`/dashboard/tickets/${made}`} className="underline underline-offset-2" style={{ color: "#fff" }}>{made}</Link>.</span> : null}
      </div>
    </form>
  );
}

/** Copies the ticket as text, ready to paste into the app's own project. */
function CopyTicket({ t, appName }: { t: Ticket; appName: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  return (
    <>
      <button
        type="button"
        className={btn}
        style={outline}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(ticketText(t, appName));
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "copied" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} Copy for developers
      </button>
      <span role="status" className="text-sm" style={{ color: "var(--d-ink-2)" }}>{state === "copied" ? "Copied." : state === "failed" ? "The browser didn't allow copying." : ""}</span>
    </>
  );
}

export function TicketView({ ticket, appName }: { ticket: Ticket; appName: string }) {
  const { busy, save, note } = useSave();
  const at = { collection: "issues" as const, id: ticket.id, version: ticket.version };
  const pick = "grid gap-1 text-xs";
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <label className={pick} style={soft}>Status
          <select value={ticket.status} disabled={busy} onChange={(e) => void save({ ...at, patch: { status: e.target.value as Status } })} className={select} style={fieldStyle}>{options(STATUS)}</select>
        </label>
        <label className={pick} style={soft}>Priority
          <select value={priorityOf(ticket)} disabled={busy} onChange={(e) => void save({ ...at, patch: { pri: Number(e.target.value) } })} className={select} style={fieldStyle}>{options(PRIORITY)}</select>
        </label>
        <label className={pick} style={soft}>Severity
          <select value={ticket.severity ?? ""} disabled={busy} onChange={(e) => void save({ ...at, patch: { severity: Number(e.target.value) } })} className={select} style={fieldStyle}>
            {ticket.severity === undefined ? <option value="" disabled>Not set</option> : null}
            {options(SEVERITY)}
          </select>
        </label>
        <label className={pick} style={soft}>Type
          <select value={ticket.type ?? ""} disabled={busy} onChange={(e) => void save({ ...at, patch: { type: e.target.value as keyof typeof TYPE } })} className={select} style={fieldStyle}>
            {ticket.type ? null : <option value="" disabled>Not set</option>}
            {options(TYPE)}
          </select>
        </label>
        <label className={pick} style={soft}>Owner
          <select value={ticket.who} disabled={busy} onChange={(e) => void save({ ...at, patch: { who: e.target.value as keyof typeof OWNER } })} className={select} style={fieldStyle}>{options(OWNER)}</select>
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}>
          <input type="checkbox" checked={ticket.parked ?? false} disabled={busy} onChange={(e) => void save({ ...at, patch: { parked: e.target.checked } })} className="size-4" />
          Parked
        </label>
        {note}
      </div>
      <Reminder ticket={ticket} />
      <TicketText ticket={ticket} />
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4" style={{ borderColor: "var(--d-line)" }}>
        <CopyTicket t={ticket} appName={appName} />
      </div>
    </>
  );
}

/** From the day chosen, the ticket shows as an alert on every dashboard page and in the 6 PM email. */
function Reminder({ ticket }: { ticket: Ticket }) {
  const { v, set, dirty, busy, save, note } = useRecord("issues", { ...ticket, remind: ticket.remind ?? "" }, ["remind"]);
  return (
    <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save({ remind: v.remind }); }}>
      <label className="grid gap-1 text-xs" style={soft}>Remind me on
        <input type="date" value={v.remind} onChange={(e) => set({ remind: e.target.value })} className={select} style={fieldStyle} />
      </label>
      <button type="submit" className={btn} style={outline} disabled={busy || !dirty || !v.remind}>{ticket.remind ? "Change reminder" : "Set reminder"}</button>
      {ticket.remind ? <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} disabled={busy} onClick={async () => { if (await save({ remind: "" })) set({ remind: "" }); }}>Clear reminder</button> : null}
      {note}
    </form>
  );
}

const TEXT_FIELDS = [
  ["title", "Title", 300, 1],
  ["why", "Problem and why it matters", 4000, 4],
  ["next", "Next step", 1000, 3],
  ["waits", "Waiting on", 300, 1],
  ["ask", "Yes or no question", 500, 1],
  ["fix", "Details", 4000, 4],
  ["area", "Area", 80, 1],
] as const;

function TicketText({ ticket }: { ticket: Ticket }) {
  const saved = { ...ticket, next: ticket.next ?? "", waits: ticket.waits ?? "", ask: ticket.ask ?? "", fix: ticket.fix ?? "", why: ticket.why ?? "", area: ticket.area ?? "", due: ticket.due ?? "" };
  const { base, v, set, changed, dirty, busy, save, note } = useRecord("issues", saved, ["title", "why", "next", "waits", "ask", "fix", "area", "due"]);
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div className="mt-5 grid gap-4 text-sm" style={{ color: "var(--d-ink-2)" }}>
        {TEXT_FIELDS.filter(([k]) => k !== "title" && (saved[k] || k === "why" || k === "next")).map(([k, label]) => (
          <div key={k}>
            <h3 className="font-medium" style={{ color: "#fff" }}>{label}</h3>
            <p className="mt-1 whitespace-pre-wrap break-words">{saved[k] || "Nothing written yet."}</p>
          </div>
        ))}
        {saved.due ? <div><h3 className="font-medium" style={{ color: "#fff" }}>Due</h3><p className="mt-1">{day(saved.due)}</p></div> : null}
        <div className="flex items-center gap-3">
          <button type="button" className={btn} style={outline} onClick={() => setOpen(true)}>Edit text and due date</button>
          {note}
        </div>
      </div>
    );
  return (
    <form className="mt-5 grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await save(changed)) setOpen(false); }}>
      {TEXT_FIELDS.map(([k, label, max, rows]) => (
        <label key={k} className="grid gap-1 text-xs" style={soft}>{label}
          {rows === 1 ? (
            <input required={k === "title"} maxLength={max} value={v[k]} onChange={(e) => set({ [k]: e.target.value })} className={field} style={fieldStyle} />
          ) : (
            <textarea rows={rows} maxLength={max} value={v[k]} onChange={(e) => set({ [k]: e.target.value })} className={field} style={fieldStyle} />
          )}
        </label>
      ))}
      <label className="grid justify-start gap-1 text-xs" style={soft}>Due<input type="date" value={v.due} onChange={(e) => set({ due: e.target.value })} className={select} style={fieldStyle} /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btn} style={solid} disabled={busy || !dirty || !v.title.trim()}>Save</button>
        <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} onClick={() => { set(Object.fromEntries((["title", "why", "next", "waits", "ask", "fix", "area", "due"] as const).map((k) => [k, base[k]]))); setOpen(false); }}>Cancel</button>
        {note}
      </div>
    </form>
  );
}

function Entries({ list }: { list: Activity[] }) {
  return (
    <ul>
      {[...list].reverse().map((a, i) => (
        <li key={`${a.at}-${list.length - i}`} className="border-t py-3 text-sm" style={{ borderColor: "var(--d-line)" }}>
          <p className="break-words text-xs" style={soft}>{a.by} · {when(a.at)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words" style={{ color: a.kind === "comment" ? "#fff" : "var(--d-ink-2)" }}>{a.text}</p>
          {a.file ? (
            <a href={`/api/dashboard/tickets/file/${a.file.id}`} target="_blank" rel="noreferrer" className="mt-2 block">
              {/* eslint-disable-next-line @next/next/no-img-element -- private, behind the session; the image optimizer would cache it */}
              <img src={`/api/dashboard/tickets/file/${a.file.id}`} alt={`Screenshot: ${a.file.name}`} loading="lazy" className="max-h-72 max-w-full rounded-lg border" style={{ borderColor: "var(--d-line)" }} />
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const KINDS = { blockedBy: "Blocked by", blocks: "Blocks", related: "Related to" } as const;
type Kind = keyof typeof KINDS;

/** What this ticket waits for, what waits for it, and what belongs with it. */
export function TicketLinks({ ticket, tickets }: { ticket: Ticket; tickets: Ticket[] }) {
  const { busy, save, note, setMsg } = useSave();
  const [kind, setKind] = useState<Kind>("blockedBy");
  const [number, setNumber] = useState("");
  const lists: Record<Kind, Ticket[]> = { blockedBy: blockersOf(ticket, tickets), blocks: blockedByThis(ticket, tickets), related: relatedTo(ticket, tickets) };
  const put = (t: Ticket, key: "blockedBy" | "related", other: string, on: boolean) =>
    save({ collection: "issues", id: t.id, version: t.version, patch: { [key]: [...(t[key] ?? []).filter((x) => x !== other), ...(on ? [other] : [])] } });
  const remove = (k: Kind, other: Ticket) =>
    k === "blockedBy" ? put(ticket, k, other.id, false)
    : k === "blocks" ? put(other, "blockedBy", ticket.id, false)
    : ticket.related?.includes(other.id) ? put(ticket, k, other.id, false)
    : put(other, k, ticket.id, false);
  return (
    <>
      {(Object.keys(KINDS) as Kind[]).filter((k) => lists[k].length).map((k) => (
        <div key={k} className="mb-4">
          <h3 className="text-sm font-medium" style={{ color: "#fff" }}>{KINDS[k]}</h3>
          <ul>
            {sortTickets(lists[k]).map((x) => (
              <li key={x.id} className="flex items-start justify-between gap-2 py-1.5 text-sm">
                <span className="min-w-0">
                  <Link href={`/dashboard/tickets/${ticketNumber(x.id)}`} className="underline-offset-2 hover:underline" style={{ color: "var(--d-ink-2)" }}><span className="font-medium tabular-nums">{ticketNumber(x.id)}</span> {x.title}</Link>
                  <span className="mt-0.5 block" style={soft}><StatusOf t={x} /></span>
                </span>
                <button type="button" aria-label={`Remove link: ${KINDS[k]} ${ticketNumber(x.id)}`} disabled={busy} onClick={() => void remove(k, x)} className="grid size-10 shrink-0 place-items-center rounded-full disabled:opacity-50" style={soft}><X className="size-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {ticket.status !== "done" && lists.blockedBy.length && !openBlockersOf(ticket, tickets).length ? <p className="mb-4 text-sm" style={{ color: "var(--d-ink-2)" }}>Everything that blocked this is done, so it can go ahead.</p> : null}
      <form
        className="grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const id = number.trim().toLowerCase().split(" ")[0];
          const other = tickets.find((x) => x.id === id);
          if (!other) return setMsg({ ok: false, text: "There is no ticket with that number." });
          if (kind === "related" ? lists.related.includes(other) : lists[kind].includes(other)) return setMsg({ ok: false, text: "That link is already here." });
          if (await (kind === "blocks" ? put(other, "blockedBy", ticket.id, true) : put(ticket, kind, other.id, true))) setNumber("");
        }}
      >
        <div className="flex flex-wrap gap-2">
          <select aria-label="Kind of link" value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={select} style={fieldStyle}>{options(KINDS)}</select>
          <input aria-label="Ticket number" placeholder="Number, such as ID-04" list="ticket-numbers" value={number} onChange={(e) => setNumber(e.target.value)} className={`${field} min-w-0 flex-1`} style={fieldStyle} />
          <datalist id="ticket-numbers">{sortTickets(tickets, "number").filter((x) => x.id !== ticket.id).map((x) => <option key={x.id} value={ticketNumber(x.id)}>{x.title}</option>)}</datalist>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={btn} style={outline} disabled={busy || !number.trim()}>Add link</button>
          {note}
        </div>
      </form>
    </>
  );
}

const toBase64 = (b: Blob) =>
  new Promise<string>((done, failed) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result).split(",")[1]);
    r.onerror = failed;
    r.readAsDataURL(b);
  });

/** The picture as it is when it is small enough, otherwise redrawn smaller. Null when it isn't a picture the browser can read. */
async function toImage(f: File) {
  let blob: Blob = f;
  if (f.size > MAX_IMAGE || !(IMAGE_TYPES as readonly string[]).includes(f.type)) {
    const pic = await createImageBitmap(f).catch(() => null);
    if (!pic) return null;
    for (const longest of [2400, 1600, 1000]) {
      const by = Math.min(1, longest / Math.max(pic.width, pic.height));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(pic.width * by), height: Math.round(pic.height * by) });
      canvas.getContext("2d")!.drawImage(pic, 0, 0, canvas.width, canvas.height);
      blob = (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85))) ?? blob;
      if (blob.size <= MAX_IMAGE) break;
    }
    if (blob.size > MAX_IMAGE) return null;
  }
  return { name: (f.name || "screenshot").slice(0, 120), type: blob.type, data: await toBase64(blob) };
}

export function TicketComments({ ticket }: { ticket: Ticket }) {
  const { busy, send, note, setMsg } = useSave();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [round, setRound] = useState(0); // a new file input, because a file input can't be emptied
  return (
    <>
      <form
        className="mb-4 grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const image = file ? await toImage(file) : undefined;
          if (image === null) return setMsg({ ok: false, text: "That file isn't a picture that can be added." });
          if (!(await send({ action: "comment", comment: { id: ticket.id, text, image } }, "Added."))) return;
          setText("");
          setFile(null);
          setRound((n) => n + 1);
        }}
      >
        <textarea aria-label="Comment" placeholder="Add a comment" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} onPaste={(e) => { const f = e.clipboardData.files[0]; if (f) { e.preventDefault(); setFile(f); } }} className={field} style={fieldStyle} />
        <label className="grid gap-1 text-xs" style={soft}>Screenshot, optional: choose a file, or paste one into the box above
          <input key={round} type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm file:mr-3 file:min-h-10 file:rounded-full file:border-0 file:bg-white/10 file:px-4 file:text-white" />
        </label>
        {file ? <p className="break-all text-xs" style={{ color: "var(--d-ink-2)" }}>Will be added: {file.name}</p> : null}
        <div className="flex items-center gap-3">
          <button type="submit" className={`${btn} shrink-0`} style={solid} disabled={busy || (!text.trim() && !file)}>Add comment</button>
          {note}
        </div>
      </form>
      <Entries list={commentsOf(ticket)} />
    </>
  );
}

/** Who changed what, and when. The site only ever adds to it. */
export function TicketHistory({ ticket }: { ticket: Ticket }) {
  return (
    <>
      <Entries list={historyOf(ticket)} />
      <p className="mt-2 text-xs" style={soft}>Last changed {when(ticket.updatedAt)} by {ticket.updatedBy}.</p>
    </>
  );
}
