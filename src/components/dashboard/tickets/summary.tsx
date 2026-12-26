import Link from "next/link";
import { Card } from "@/components/dashboard/parts";
import { STANDS, standsWith, summarize, summaryText } from "@/lib/plans/ticket-summary";
import { ticketNumber, type Ticket } from "@/lib/plans/tickets";
import { StatusOf } from "./client";

const soft = { color: "var(--d-ink-3)" };
const link = "underline underline-offset-2";
const list = (filters: Record<string, string>) => `/dashboard/tickets?${new URLSearchParams(Object.entries(filters).filter(([, v]) => v))}#list`;
const SHOWN = 5;

function Short({ title, hint, tickets, all }: { title: string; hint: string; tickets: Ticket[]; all: string }) {
  return (
    <section>
      <h3 className="text-sm font-medium" style={{ color: "#fff" }}>{title}: {tickets.length}</h3>
      <p className="mt-0.5 text-xs" style={soft}>{hint}</p>
      <ul className="mt-2">
        {tickets.slice(0, SHOWN).map((t) => (
          <li key={t.id} className="border-t py-2.5 text-sm" style={{ borderColor: "var(--d-line)" }}>
            <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}><span className="tabular-nums">{ticketNumber(t.id)}</span> {t.title}</Link>
            {t.next ? <p className="mt-0.5 line-clamp-2 text-xs" style={{ color: "var(--d-ink-2)" }}>Next: {t.next}</p> : null}
            <p className="mt-1" style={soft}><StatusOf t={t} /></p>
          </li>
        ))}
      </ul>
      {tickets.length > SHOWN ? <Link href={all} className={`mt-1 inline-block py-2 text-sm ${link}`}>See all {tickets.length}</Link> : null}
    </section>
  );
}

/** Where all the tickets stand, from the tickets as they are now. */
export function TicketSummary({ tickets, apps }: { tickets: Ticket[]; apps: { id: string; name: string }[] }) {
  const s = summarize(tickets, apps);
  const stands = standsWith(s.total);
  return (
    <Card title="Where things stand">
      <p className="max-w-3xl text-[15px] leading-relaxed" style={{ color: "var(--d-ink-2)" }}>{summaryText(s)}</p>
      <div className="mt-5 grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <Short title="Needs you" hint={`Yours, or shared with Claude. The most urgent come first.${s.youParked ? ` ${s.youParked} more ${s.youParked === 1 ? "is" : "are"} parked.` : ""}`} tickets={s.you} all={list({ owner: "you", status: "active" })} />
        <Short title="Critical and open" hint="The most serious problems that aren't fixed yet." tickets={s.critical} all={list({ severity: "0" })} />
      </div>
      <h3 className="mt-6 text-sm font-medium" style={{ color: "#fff" }}>Tickets by status</h3>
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
    </Card>
  );
}
