"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { field, fieldStyle, soft, useSave } from "@/components/dashboard/plans/client";
import { openBlockersOf } from "@/lib/plans/ticket-links";
import { isDepends, moveTo, STANDS, standOf, type Stand } from "@/lib/plans/ticket-summary";
import { commentsOf, isCustomer, OWNER, PRIORITY, priorityOf, severityOf, sortTickets, statusText, ticketNumber, TYPE, type Ticket } from "@/lib/plans/tickets";
import { day, Dot, options, select } from "./client";

const COLUMNS = Object.keys(STANDS) as Stand[];
/** Done only grows, so it opens with the latest ones. */
const LATEST = 20;

/** The Kanban board: one column per status. A move shows at once and goes back if it can't be saved. */
export function TicketBoard({ tickets, apps, only }: { tickets: Ticket[]; apps: { id: string; name: string }[]; only?: string }) {
  const params = useSearchParams();
  const { save, note } = useSave();
  const [q, setQ] = useState("");
  const [moved, setMoved] = useState<Record<string, { stand: Stand; version: number; saving: boolean }>>({});
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Stand | null>(null);
  const [allDone, setAllDone] = useState(false);

  const get = (key: string) => params.get(key) ?? "";
  const put = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };
  const name = (id: string) => apps.find((a) => a.id === id)?.name ?? id;
  // A move counts until the page has a newer copy of the ticket.
  const pending = (t: Ticket) => (moved[t.id] && (moved[t.id].saving || moved[t.id].version > t.version) ? moved[t.id] : null);
  const where = (t: Ticket) => pending(t)?.stand ?? standOf(t);

  async function move(t: Ticket, stand: Stand) {
    const now = pending(t);
    if (now?.saving || where(t) === stand) return;
    const version = now?.version ?? t.version;
    setMoved((m) => ({ ...m, [t.id]: { stand, version, saving: true } }));
    const r = await save({ collection: "issues", id: t.id, version, patch: moveTo(t, stand) }, `${ticketNumber(t.id)} moved to ${STANDS[stand]}.`);
    setMoved((m) => {
      const next = { ...m };
      if (r?.version) next[t.id] = { stand, version: r.version, saving: false };
      else if (now) next[t.id] = now;
      else delete next[t.id];
      return next;
    });
  }

  const needle = q.trim().toLowerCase();
  const found = tickets.filter(
    (t) =>
      (!(only ?? get("app")) || t.app === (only ?? get("app"))) &&
      (!get("owner") || t.who === get("owner") || (t.who === "both" && ["you", "claude"].includes(get("owner")))) &&
      (!get("priority") || String(priorityOf(t)) === get("priority")) &&
      (!needle || [t.id, t.title, t.next, t.area].join(" ").toLowerCase().includes(needle)),
  );
  const pick = (key: string, label: string, all: string, choices: React.ReactNode) => (
    <select aria-label={label} value={get(key)} onChange={(e) => put(key, e.target.value)} className={select} style={fieldStyle}>
      <option value="">{all}</option>
      {choices}
    </select>
  );

  return (
    <div className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search tickets" placeholder="Search by number or words" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        {only ? null : pick("app", "App", "All apps", apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>))}
        {pick("owner", "Owner", "All owners", options(OWNER))}
        {pick("priority", "Priority", "All priorities", options(PRIORITY))}
        {note}
      </div>
      <div className="-mx-4 flex snap-x snap-proximity scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {COLUMNS.filter((c) => !isDepends(c) || found.some((t) => where(t) === c)).map((c) => {
          const cards = sortTickets(found.filter((t) => where(t) === c), c === "done" ? "updated" : "priority");
          const shown = c === "done" && !allDone ? cards.slice(0, LATEST) : cards;
          return (
            <section
              key={c}
              aria-label={`${STANDS[c]}, ${cards.length}`}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setOver(c);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                const t = tickets.find((x) => x.id === drag);
                setDrag(null);
                setOver(null);
                if (t) void move(t, c);
              }}
              className="flex max-h-[78dvh] w-[82vw] max-w-80 shrink-0 snap-start flex-col rounded-2xl border sm:w-64 sm:max-w-none xl:w-0 xl:min-w-48 xl:flex-1"
              style={{ background: "var(--d-card)", borderColor: over === c ? "#fff" : "var(--d-line)" }}
            >
              <h2 className="flex items-center gap-2 px-3 pb-2 pt-3 text-sm font-semibold" style={{ color: "#fff" }}>
                <Dot status={c === "parked" ? "todo" : c} />
                {STANDS[c]}
                <span className="font-normal tabular-nums" style={soft}>{cards.length}</span>
              </h2>
              <ul className="grid min-h-24 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto px-2 pb-2">
                {shown.map((t) => {
                  const by = openBlockersOf(t, tickets);
                  const said = commentsOf(t).length;
                  return (
                    <li
                      key={t.id}
                      draggable={!pending(t)?.saving}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", ticketNumber(t.id));
                        setDrag(t.id);
                      }}
                      onDragEnd={() => {
                        setDrag(null);
                        setOver(null);
                      }}
                      className="grid cursor-grab grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border p-3 active:cursor-grabbing"
                      style={{ background: "var(--d-card-2)", borderColor: "var(--d-line)", opacity: drag === t.id || pending(t)?.saving ? 0.5 : 1 }}
                    >
                      <Link draggable={false} href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="break-words text-sm font-medium leading-snug underline-offset-2 hover:underline" style={{ color: "#fff" }}>{t.title}</Link>
                      <p className="flex items-center justify-between gap-2 text-xs" style={{ color: "var(--d-ink-2)" }}>
                        <span><span className="font-medium tabular-nums">{ticketNumber(t.id)}</span> · {name(t.app)}</span>
                        {said ? <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${said} ${said === 1 ? "comment" : "comments"}`}><MessageSquare className="size-3.5" aria-hidden />{said}</span> : null}
                      </p>
                      <p className="text-xs" style={soft}>
                        {priorityOf(t) !== 1 ? <><span style={priorityOf(t) === 0 ? { color: "#fff", fontWeight: 500 } : undefined}>{PRIORITY[priorityOf(t)]}</span> · </> : null}
                        {t.severity !== undefined ? <><span style={t.severity === 0 ? { color: "#fff", fontWeight: 500 } : undefined}>{severityOf(t)}</span> · </> : null}
                        {isCustomer(t) ? <><span style={{ color: "#fff", fontWeight: 500 }}>{TYPE.customer}</span> · </> : null}
                        {t.type && t.type !== "customer" ? `${TYPE[t.type]} · ` : null}
                        {OWNER[t.who]}
                        {t.due && c !== "done" ? ` · Due ${day(t.due)}` : null}
                      </p>
                      {c === "parked" && isDepends(t.status) ? <p className="text-xs" style={{ color: "var(--d-ink-2)" }}>{statusText({ status: t.status })}</p> : null}
                      {by.length ? <p className="text-xs" style={{ color: "var(--d-ink-2)" }}>Blocked by {by.map((b) => ticketNumber(b.id)).join(", ")}</p> : null}
                      <label className="flex items-center gap-2 text-xs" style={soft}>
                        Move to
                        <select aria-label={`Move ${ticketNumber(t.id)} to`} value={c} disabled={pending(t)?.saving} onChange={(e) => void move(t, e.target.value as Stand)} className="h-10 min-w-0 flex-1 rounded-lg border px-2 text-xs sm:h-8" style={fieldStyle}>{options(STANDS)}</select>
                      </label>
                    </li>
                  );
                })}
                {cards.length ? null : <li className="px-1 py-2 text-xs" style={soft}>No tickets here.</li>}
                {shown.length < cards.length ? <li><button type="button" onClick={() => setAllDone(true)} className="min-h-10 w-full rounded-xl text-sm underline underline-offset-2" style={{ color: "var(--d-ink-2)" }}>Show all {cards.length}</button></li> : null}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
