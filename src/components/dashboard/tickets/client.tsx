"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { btn, field, fieldStyle, outline, soft, solid, useRecord, useSave } from "@/components/dashboard/plans/client";
import { OWNER, PRIORITY, priorityOf, STATUS, ticketNumber, ticketText, TYPE, type Ticket } from "@/lib/plans/tickets";

type App = { id: string; name: string };
type Status = keyof typeof STATUS;

const select = "h-10 rounded-xl border px-2 text-sm";
/* Marks, never text colours: the word beside each dot carries the meaning. */
const DOT: Record<Status, string> = { todo: "#8c8b84", doing: "#5b9dff", waiting: "#fab219", done: "#0ca30c" };
const Dot = ({ status }: { status: Status }) => <span className="size-2 shrink-0 rounded-full" style={{ background: DOT[status] }} aria-hidden />;

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const options = (o: Record<string, string> | readonly string[]) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);

const FILTERS = [["open", "Open"], ["todo", "To do"], ["doing", "Working on it"], ["waiting", "Waiting"], ["done", "Done"], ["all", "All"]] as const;
const inFilter = (t: Ticket, f: string) => (f === "all" ? true : f === "open" ? t.status !== "done" : t.status === f);

/** The list. App and status live in the address, so coming back from a ticket keeps them; the search text doesn't, because it can quote a ticket. */
export function TicketList({ tickets, apps }: { tickets: Ticket[]; apps: App[] }) {
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const app = params.get("app") ?? "";
  const asked = params.get("status") ?? "open";
  const status = FILTERS.some(([k]) => k === asked) ? asked : "open";
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  const name = (id: string) => apps.find((a) => a.id === id)?.name ?? id;
  const needle = q.trim().toLowerCase();
  const found = tickets.filter((t) => (!app || t.app === app) && (!needle || `${t.id} ${t.title} ${t.fix ?? ""} ${t.why ?? ""}`.toLowerCase().includes(needle)));
  const rows = found.filter((t) => inFilter(t, status));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search tickets" placeholder="Search by number or words" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        <select aria-label="App" value={app} onChange={(e) => put("app", e.target.value)} className={select} style={fieldStyle}>
          <option value="">All apps</option>
          {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      <div role="group" aria-label="Status" className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={status === k} onClick={() => put("status", k === "open" ? "" : k)} className="min-h-10 shrink-0 rounded-full px-3.5 text-sm tabular-nums" style={status === k ? solid : { background: "var(--d-card-2)", color: "var(--d-ink-2)" }}>
            {label} {found.filter((t) => inFilter(t, k)).length}
          </button>
        ))}
      </div>
      <ul>
        {rows.map((t) => (
          <li key={t.id} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="grid gap-1 rounded-lg py-3 transition-colors hover:bg-white/5 sm:grid-cols-[104px_1fr_132px] sm:items-baseline sm:gap-3 sm:px-2">
              <span className="text-xs font-medium tabular-nums" style={{ color: "var(--d-ink-2)" }}>{ticketNumber(t.id)}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium" style={{ color: "#fff" }}>{t.title}</span>
                <span className="mt-0.5 block text-xs" style={soft}>{[name(t.app), t.type ? TYPE[t.type] : "", PRIORITY[priorityOf(t)], OWNER[t.who]].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="inline-flex items-center gap-2 text-xs" style={{ color: "var(--d-ink-2)" }}><Dot status={t.status} />{STATUS[t.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length ? null : <p className="py-3 text-sm" style={soft}>No tickets match.</p>}
    </>
  );
}

const BLANK = { title: "", type: "bug", pri: 1, who: "claude", fix: "", why: "" };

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
        <label className={label} style={soft}>Owner<select value={v.who} onChange={(e) => set({ who: e.target.value })} className={select} style={fieldStyle}>{options(OWNER)}</select></label>
      </div>
      <label className={label} style={soft}>What needs doing<textarea rows={3} maxLength={4000} value={v.fix} onChange={(e) => set({ fix: e.target.value })} className={field} style={fieldStyle} /></label>
      <label className={label} style={soft}>Why it matters, optional<textarea rows={2} maxLength={4000} value={v.why} onChange={(e) => set({ why: e.target.value })} className={field} style={fieldStyle} /></label>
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
        <label className={pick} style={soft}>Type
          <select value={ticket.type ?? ""} disabled={busy} onChange={(e) => void save({ ...at, patch: { type: e.target.value as keyof typeof TYPE } })} className={select} style={fieldStyle}>
            {ticket.type ? null : <option value="" disabled>Not set</option>}
            {options(TYPE)}
          </select>
        </label>
        <label className={pick} style={soft}>Owner
          <select value={ticket.who} disabled={busy} onChange={(e) => void save({ ...at, patch: { who: e.target.value as keyof typeof OWNER } })} className={select} style={fieldStyle}>{options(OWNER)}</select>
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

function TicketText({ ticket }: { ticket: Ticket }) {
  const { base, v, set, changed, dirty, busy, save, note } = useRecord("issues", { ...ticket, fix: ticket.fix ?? "", why: ticket.why ?? "" }, ["title", "fix", "why"]);
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div className="mt-5 grid gap-4 text-sm" style={{ color: "var(--d-ink-2)" }}>
        {([["What needs doing", ticket.fix], ["Why it matters", ticket.why]] as const).map(([h, body]) => (
          <div key={h}>
            <h4 className="font-medium" style={{ color: "#fff" }}>{h}</h4>
            <p className="mt-1 whitespace-pre-wrap break-words">{body || "Nothing written yet."}</p>
          </div>
        ))}
        <div className="flex items-center gap-3">
          <button type="button" className={btn} style={outline} onClick={() => setOpen(true)}>Edit text</button>
          {note}
        </div>
      </div>
    );
  return (
    <form className="mt-5 grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await save(changed)) setOpen(false); }}>
      <label className="grid gap-1 text-xs" style={soft}>Title<input required maxLength={300} value={v.title} onChange={(e) => set({ title: e.target.value })} className={field} style={fieldStyle} /></label>
      <label className="grid gap-1 text-xs" style={soft}>What needs doing<textarea rows={5} maxLength={4000} value={v.fix} onChange={(e) => set({ fix: e.target.value })} className={field} style={fieldStyle} /></label>
      <label className="grid gap-1 text-xs" style={soft}>Why it matters<textarea rows={4} maxLength={4000} value={v.why} onChange={(e) => set({ why: e.target.value })} className={field} style={fieldStyle} /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btn} style={solid} disabled={busy || !dirty || !v.title.trim()}>Save</button>
        <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} onClick={() => { set({ title: base.title, fix: base.fix, why: base.why }); setOpen(false); }}>Cancel</button>
        {note}
      </div>
    </form>
  );
}

export function TicketActivity({ ticket }: { ticket: Ticket }) {
  const { busy, send, note } = useSave();
  const [text, setText] = useState("");
  const entries = [...(ticket.activity ?? [])].reverse();
  return (
    <>
      <form
        className="grid gap-2"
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
      <ul className="mt-4">
        {entries.map((a, i) => (
          <li key={`${a.at}-${entries.length - i}`} className="border-t py-3 text-sm" style={{ borderColor: "var(--d-line)" }}>
            <p className="break-words text-xs" style={soft}>{a.by} · {when(a.at)}</p>
            <p className="mt-1 whitespace-pre-wrap break-words" style={{ color: a.kind === "comment" ? "#fff" : "var(--d-ink-2)" }}>{a.text}</p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs" style={soft}>Last changed {when(ticket.updatedAt)}.</p>
    </>
  );
}
