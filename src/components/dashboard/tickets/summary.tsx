import Link from "next/link";
import { ChatLink } from "@/components/dashboard/ChatLink";
import { Fold } from "@/components/dashboard/parts";
import { ticketChat } from "@/lib/dashboard/chat-links";
import { STANDS, standsWith, summarize, summaryText } from "@/lib/plans/ticket-summary";
import { ticketNumber, type Ticket } from "@/lib/plans/tickets";
import { StatusOf } from "./client";

const soft = { color: "var(--d-ink-3)" };
const link = "underline underline-offset-2";
const list = (filters: Record<string, string>) => `/dashboard/tickets?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v))}#list`;
const SHOWN = 3;
type AppRow = { id: string; name: string; chat?: string };

function Short({ title, hint, tickets, all, apps }: { title?: string; hint?: string; tickets: Ticket[]; all: string; apps?: AppRow[] }) {
  return (
    <section>
      {title ? <h2 className="text-[15px] font-semibold" style={{ color: "#fff" }}>{title}: {tickets.length}</h2> : null}
      {hint ? <p className="mt-0.5 text-xs" style={soft}>{hint}</p> : null}
      <ul className="mt-2">
        {tickets.slice(0, SHOWN).map((t) => (
          <li key={t.id} className="border-t py-2.5 text-sm" style={{ borderColor: "var(--d-line)" }}>
            <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}><span className="tabular-nums">{ticketNumber(t.id)}</span> {t.title}</Link>
            {t.next ? <p className="mt-0.5 line-clamp-2 text-xs" style={{ color: "var(--d-ink-2)" }}>Next: {t.next}</p> : null}
            <p className="mt-1" style={soft}><StatusOf t={t} /></p>
            {apps ? <ChatLink href={ticketChat(t, apps)} about={ticketNumber(t.id)} /> : null}
          </li>
        ))}
      </ul>
      {tickets.length > SHOWN ? <Link href={all} className={`mt-1 inline-block py-2 text-sm ${link}`}>See all {tickets.length}</Link> : null}
    </section>
  );
}

/** Where all the tickets stand, from the tickets as they are now. */
export function TicketSummary({ tickets, apps }: { tickets: Ticket[]; apps: AppRow[] }) {
  const s = summarize(tickets, apps);
  const stands = standsWith(s.total);
  return (
    <section aria-label="Where things stand" className="dash-card px-5 pb-1 pt-5 sm:px-6">
      <div className="mb-4">
        <Short title="Needs you" hint={s.youParked ? `${s.youParked} more ${s.youParked === 1 ? "is" : "are"} parked.` : undefined} tickets={s.you} apps={apps} all={list({ owner: "you", status: "active" })} />
      </div>
      <Fold title="Critical and open" value={s.critical.length}><Short tickets={s.critical} all={list({ severity: "0" })} /></Fold>
      <Fold title="Counts" value={`${s.open} open, ${s.total.done} done`}>
      <p className="mb-3 max-w-3xl text-sm leading-relaxed" style={{ color: "var(--d-ink-2)" }}>{summaryText(s)}</p>
      <div className="overflow-x-auto" role="region" aria-label="Tickets by status" tabIndex={0}>
        <table className="w-full min-w-[680px] text-left text-sm tabular-nums" style={{ color: "var(--d-ink-2)" }}>
          <thead>
            <tr className="text-xs" style={soft}>{["App", ...stands.map((k) => STANDS[k]), "Total"].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {[...s.apps, { id: "", name: "All apps", n: s.total }].map((a) => (
              <tr key={a.id} className="border-t" style={{ borderColor: "var(--d-line)", ...(a.id ? {} : { color: "#fff", fontWeight: 500 }) }}>
                <th scope="row" className="py-2.5 pr-3 font-medium" style={{ color: "#fff" }}>{a.name}</th>
                {stands.map((k) => <td key={k} className="py-2.5 pr-3">{a.n[k] ? <Link href={list({ app: a.id, status: k })} aria-label={`${a.name}, ${STANDS[k]}: ${a.n[k]}`} className="underline-offset-2 hover:underline">{a.n[k]}</Link> : 0}</td>)}
                <td className="py-2.5 pr-3"><Link href={list({ app: a.id, status: "all" })} aria-label={`${a.name}, total: ${stands.reduce((n, k) => n + a.n[k], 0)}`} className="underline-offset-2 hover:underline">{stands.reduce((n, k) => n + a.n[k], 0)}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </Fold>
    </section>
  );
}
