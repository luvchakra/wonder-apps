import Link from "next/link";
import { Card, Empty } from "@/components/dashboard/parts";
import { chains, clearFirst, openBlockersOf, type Chain } from "@/lib/plans/ticket-links";
import { OWNER, priorityOf, ticketNumber, type Ticket } from "@/lib/plans/tickets";
import { StatusOf } from "./client";

const soft = { color: "var(--d-ink-3)" };
const to = (t: Ticket) => `/dashboard/tickets/${ticketNumber(t.id)}`;

/* Sizes of the drawing, in pixels. */
const W = 232, H = 92, GAP_X = 64, GAP_Y = 14;
const x = (col: number) => col * (W + GAP_X);
const y = (row: number) => row * (H + GAP_Y);

function ChainMap({ chain }: { chain: Chain }) {
  const at = new Map(chain.columns.flatMap((col, c) => col.map((t, r) => [t.id, { x: x(c), y: y(r) }] as const)));
  const width = x(chain.columns.length - 1) + W;
  const height = y(Math.max(...chain.columns.map((c) => c.length)) - 1) + H;
  return (
    <div className="overflow-x-auto border-t py-5" style={{ borderColor: "var(--d-line)" }}>
      <div className="relative" style={{ width, height }}>
        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          {chain.edges.map(([from, dest]) => {
            const a = at.get(from)!, b = at.get(dest)!;
            const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 7, y2 = b.y + H / 2, bend = GAP_X / 2;
            return (
              <g key={`${from}-${dest}`} stroke="#8c8b84" fill="none" strokeWidth={1.5}>
                <path d={`M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`} />
                <path d={`M${x2} ${y2 - 4} l6 4 l-6 4 z`} fill="#8c8b84" stroke="none" />
              </g>
            );
          })}
        </svg>
        {chain.columns.flatMap((col) =>
          col.map((t) => (
            <Link key={t.id} href={to(t)} className="absolute flex flex-col gap-1 overflow-hidden rounded-xl border p-3 transition-colors hover:border-white/40" style={{ left: at.get(t.id)!.x, top: at.get(t.id)!.y, width: W, height: H, borderColor: "var(--d-line)", background: "var(--d-card-2)" }}>
              <span className="flex items-center justify-between gap-2 text-xs" style={{ color: "var(--d-ink-2)" }}>
                <span className="font-medium tabular-nums">{ticketNumber(t.id)}</span>
                <StatusOf t={t} />
              </span>
              <span className="line-clamp-2 text-sm leading-snug" style={{ color: "#fff" }}>{t.title}</span>
            </Link>
          )),
        )}
      </div>
    </div>
  );
}

export function TicketMap({ tickets, apps }: { tickets: Ticket[]; apps: { id: string; name: string }[] }) {
  const open = tickets.filter((t) => t.status !== "done");
  const maps = chains(tickets);
  const first = clearFirst(tickets);
  const counts = (l: Ticket[]) => [l.length, l.filter((t) => t.status === "doing").length, l.filter((t) => openBlockersOf(t, tickets).length).length, l.filter((t) => !t.parked && (t.who === "you" || t.who === "both")).length, l.filter((t) => priorityOf(t) === 0).length, l.filter((t) => t.parked).length];
  const rows = apps.map((a) => ({ ...a, n: counts(open.filter((t) => t.app === a.id)) })).filter((r) => r.n[0]);
  return (
    <>
      <Link href="/dashboard/tickets" className="text-sm underline underline-offset-2">All tickets</Link>
      <Card title="Clear these first" hint="Nothing blocks these, and others wait on them. The ones holding up the most come first.">
        {first.length ? (
          <ul>
            {first.map(({ t, holds }) => (
              <li key={t.id} className="border-t py-3 text-sm first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)", color: "var(--d-ink-2)" }}>
                <Link href={to(t)} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}><span className="tabular-nums">{ticketNumber(t.id)}</span> {t.title}</Link>
                {t.next ? <p className="mt-1">Next: {t.next}</p> : null}
                <p className="mt-1 text-xs" style={soft}>
                  Owner: {OWNER[t.who]}. Holds up{" "}
                  {holds.map((h, i) => <span key={h.id}>{i ? ", " : ""}<Link href={to(h)} title={h.title} className="underline underline-offset-2">{ticketNumber(h.id)}</Link></span>)}.
                </p>
              </li>
            ))}
          </ul>
        ) : <Empty>No open ticket holds another one up.</Empty>}
      </Card>
      {maps.length ? (
        <Card title="Chains" hint="An arrow goes from a ticket to the one that waits for it. Read from left to right; closed tickets are left out.">
          {maps.map((c) => <ChainMap key={c.columns[0][0].id} chain={c} />)}
        </Card>
      ) : null}
      <Card title="Open tickets by app" hint="A ticket can count in more than one column.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm tabular-nums" style={{ color: "var(--d-ink-2)" }}>
            <thead>
              <tr className="text-xs" style={soft}>{["App", "Open", "In progress", "Blocked", "Needs you", "Urgent", "Parked"].map((h) => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {[...rows, { id: "", name: "All apps", n: counts(open) }].map((r) => (
                <tr key={r.id} className="border-t" style={{ borderColor: "var(--d-line)", ...(r.id ? {} : { color: "#fff", fontWeight: 500 }) }}>
                  <th scope="row" className="py-2.5 pr-3 font-medium" style={{ color: "#fff" }}>{r.id ? <Link href={`/dashboard/tickets?app=${r.id}`} className="underline-offset-2 hover:underline">{r.name}</Link> : r.name}</th>
                  {r.n.map((n, i) => <td key={i} className="py-2.5 pr-3">{n}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
