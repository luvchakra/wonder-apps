"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { btn, field, fieldStyle, outline, soft, solid, useRecord, useSave } from "@/components/dashboard/plans/client";
import { commentsOf, historyOf, OWNER, PRIORITY, priorityOf, SEVERITY, severityOf, SORTS, sortTickets, STATUS, ticketNumber, ticketText, TYPE, type Activity, type Sort, type Ticket } from "@/lib/plans/tickets";

type App = { id: string; name: string };
type Status = keyof typeof STATUS;

const select = "h-10 rounded-xl border px-2 text-sm";
/* Marks, never text colours: the word beside each dot carries the meaning. */
const DOT: Record<Status, string> = { todo: "#8c8b84", doing: "#5b9dff", waiting: "#fab219", done: "#0ca30c" };
const Dot = ({ status }: { status: Status }) => <span className="size-2 shrink-0 rounded-full" style={{ background: DOT[status] }} aria-hidden />;

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const options = (o: Record<string, string> | readonly string[]) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);

const FILTERS = [["open", "Open"], ["todo", "To do"], ["doing", "Working on it"], ["waiting", "Waiting"], ["done", "Done"], ["all", "All"]] as const;
const inFilter = (t: Ticket, f: string) => (f === "all" ? true : f === "open" ? t.status !== "done" : t.status === f);

/** The list. Filters and order live in the address, so coming back from a ticket keeps them; the search text doesn't, because it can quote a ticket. */
export function TicketList({ tickets, apps }: { tickets: Ticket[]; apps: App[] }) {
  const params = useSearchParams();
  const [q, setQ] = useState("");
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
      (!get("app") || t.app === get("app")) &&
      (!get("owner") || t.who === get("owner") || (t.who === "both" && ["you", "claude"].includes(get("owner")))) &&
      (!get("priority") || String(priorityOf(t)) === get("priority")) &&
      (!get("severity") || String(t.severity) === get("severity")) &&
      (!needle || [t.id, t.title, t.next, t.fix, t.why, t.area].join(" ").toLowerCase().includes(needle)),
  );
  const rows = sortTickets(found.filter((t) => inFilter(t, status)), sort);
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
        {pick("app", "App", "All apps", apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>))}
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
            {label} {found.filter((t) => inFilter(t, k)).length}
          </button>
        ))}
      </div>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[1040px] text-left text-sm" style={{ color: "var(--d-ink-2)" }}>
          <thead>
            <tr className="text-xs" style={soft}>
              {["Number", "Ticket", "App", "Type", "Priority", "Severity", "Status", "Owner", "Due", "Comments", "Changed"].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="border-t align-top transition-colors hover:bg-white/5" style={{ borderColor: "var(--d-line)" }}>
                <td className="whitespace-nowrap py-3 pr-3 text-xs font-medium tabular-nums">{ticketNumber(t.id)}</td>
                <td className="min-w-64 py-3 pr-3">
                  <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}>{t.title}</Link>
                  {t.next && t.status !== "done" ? <span className="mt-0.5 line-clamp-2 text-xs" style={soft}>Next: {t.next}</span> : null}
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
        {rows.map((t) => (
          <li key={t.id} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="grid gap-1 py-3">
              <span className="flex items-center justify-between gap-3 text-xs" style={{ color: "var(--d-ink-2)" }}>
                <span className="font-medium tabular-nums">{ticketNumber(t.id)}</span>
                <StatusOf t={t} />
              </span>
              <span className="text-sm font-medium" style={{ color: "#fff" }}>{t.title}</span>
              <span className="text-xs" style={soft}>
                {[name(t.app), t.type && TYPE[t.type], `${PRIORITY[priorityOf(t)]} priority`, t.severity !== undefined && `${severityOf(t)} severity`, OWNER[t.who], t.due && `Due ${day(t.due)}`].filter(Boolean).join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length ? null : <p className="py-3 text-sm" style={soft}>No tickets match.</p>}
    </>
  );
}

const StatusOf = ({ t }: { t: Ticket }) => (
  <span className="inline-flex items-center gap-2 text-xs"><Dot status={t.status} />{t.parked && t.status !== "done" ? "Parked" : STATUS[t.status]}</span>
);

const BLANK = { title: "", type: "bug", pri: 1, severity: 1, who: "claude", next: "", due: "", fix: "", why: "" };

export function NewTicketForm({ apps }: { apps: App[] }) {
  const { busy, send, note } = useSave();
  const [v, setV] = useState({ ...BLANK, app: "" });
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
      <TicketText ticket={ticket} />
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4" style={{ borderColor: "var(--d-line)" }}>
        <CopyTicket t={ticket} appName={appName} />
      </div>
    </>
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
            <h4 className="font-medium" style={{ color: "#fff" }}>{label}</h4>
            <p className="mt-1 whitespace-pre-wrap break-words">{saved[k] || "Nothing written yet."}</p>
          </div>
        ))}
        {saved.due ? <div><h4 className="font-medium" style={{ color: "#fff" }}>Due</h4><p className="mt-1">{day(saved.due)}</p></div> : null}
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
        </li>
      ))}
    </ul>
  );
}

export function TicketComments({ ticket }: { ticket: Ticket }) {
  const { busy, send, note } = useSave();
  const [text, setText] = useState("");
  return (
    <>
      <form
        className="mb-4 grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await send({ action: "comment", comment: { id: ticket.id, text } }, "Added.")) setText("");
        }}
      >
        <textarea aria-label="Comment" placeholder="Add a comment" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={field} style={fieldStyle} />
        <div className="flex items-center gap-3">
          <button type="submit" className={btn} style={solid} disabled={busy || !text.trim()}>Add comment</button>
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
