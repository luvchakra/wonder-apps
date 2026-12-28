"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, X } from "lucide-react";
import { btn, field, fieldStyle, outline, soft, solid, useRecord, useSave } from "@/components/dashboard/plans/client";
import { IMAGE_TYPES, MAX_IMAGE } from "@/lib/plans/schema";
import { blockedByThis, blockersOf, openBlockersOf, relatedTo } from "@/lib/plans/ticket-links";
import { commentsOf, historyOf, OWNER, PRIORITY, priorityOf, SEVERITY, sortTickets, STATUS, statusText, ticketNumber, TYPE, type Activity, type Ticket } from "@/lib/plans/tickets";

type App = { id: string; name: string };
type Status = keyof typeof STATUS;

export const select = "h-10 rounded-xl border px-2 text-sm";
/* Marks, never text colours: the word beside each dot carries the meaning. */
const DOT: Record<Status, string> = { todo: "#8c8b84", doing: "#5b9dff", waiting: "#fab219", you: "#ff9f43", lawyer: "#b18cff", accountant: "#e07ad0", company: "#3fc1c9", customer: "#c9b458", check: "#8fa8c8", done: "#0ca30c" };
export const Dot = ({ status }: { status: Status }) => <span className="size-2 shrink-0 rounded-full" style={{ background: DOT[status] }} aria-hidden />;

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const options = (o: Record<string, string> | readonly string[]) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);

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

/** Copies the ticket as a prompt that an AI in the app's own project can work from. The server writes it. */
function CopyPrompt({ prompt }: { prompt: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  return (
    <>
      <button
        type="button"
        className={btn}
        style={outline}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(prompt);
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "copied" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} Copy AI prompt
      </button>
      <span role="status" className="text-sm" style={{ color: "var(--d-ink-2)" }}>{state === "copied" ? "Copied. Paste it into Claude in the app's own project." : state === "failed" ? "The browser didn't allow copying." : ""}</span>
    </>
  );
}

export function TicketView({ ticket, prompt }: { ticket: Ticket; prompt: string }) {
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
        <CopyPrompt prompt={prompt} />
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

/** Newest first. A long list scrolls in its own box, so the page stays short. */
function Entries({ list, label }: { list: Activity[]; label: string }) {
  return (
    <ul aria-label={label} tabIndex={list.length ? 0 : undefined} className="max-h-[28rem] overflow-y-auto pr-3 [scrollbar-gutter:stable] [scrollbar-width:thin]">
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
      <Entries label="Comments" list={commentsOf(ticket)} />
    </>
  );
}

/** Who changed what, and when. The site only ever adds to it. */
export function TicketHistory({ ticket }: { ticket: Ticket }) {
  return (
    <>
      <Entries label="Audit history" list={historyOf(ticket)} />
      <p className="mt-2 text-xs" style={soft}>Last changed {when(ticket.updatedAt)} by {ticket.updatedBy}.</p>
    </>
  );
}
