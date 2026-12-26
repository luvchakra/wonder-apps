import Link from "next/link";
import { Card, Empty } from "@/components/dashboard/parts";
import { chains, clearFirst, type Chain } from "@/lib/plans/ticket-links";
import { OWNER, ticketNumber, type Ticket } from "@/lib/plans/tickets";
import { StatusOf } from "./client";

const soft = { color: "var(--d-ink-3)" };
const to = (t: Ticket) => `/dashboard/tickets/${ticketNumber(t.id)}`;

/* Sizes of the drawing, in pixels: narrow enough that the next card shows at the edge of a phone. */
const W = 196, H = 112, GAP_X = 92, GAP_Y = 14;
const x = (col: number) => col * (W + GAP_X);
const y = (row: number) => row * (H + GAP_Y);

function ChainMap({ chain }: { chain: Chain }) {
  const at = new Map(chain.columns.flatMap((col, c) => col.map((t, r) => [t.id, { x: x(c), y: y(r) }] as const)));
  const width = x(chain.columns.length - 1) + W;
  const height = y(Math.max(...chain.columns.map((c) => c.length)) - 1) + H;
  const lines = chain.edges.map(([from, dest]) => {
    const a = at.get(from)!, b = at.get(dest)!;
    const turn = b.x - GAP_X, x2 = b.x - 7;
    return { key: `${from}-${dest}`, x1: a.x + W, y1: a.y + H / 2, x2, y2: b.y + H / 2, turn, mid: (turn + x2) / 2 };
  });
  return (
    <div role="region" aria-label={`Links around ${ticketNumber(chain.columns[0][0].id)}`} tabIndex={0} className="overflow-x-auto border-t py-5" style={{ borderColor: "var(--d-line)" }}>
      <div className="relative" style={{ width, height }}>
        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          {lines.map((l) => (
            <g key={l.key} stroke="#8c8b84" fill="none" strokeWidth={1.5}>
              {/* Straight behind any columns in between, then a bend in the last gap, where the label sits. */}
              <path d={`M${l.x1} ${l.y1} H${l.turn} C${l.mid} ${l.y1} ${l.mid} ${l.y2} ${l.x2} ${l.y2}`} />
              <path d={`M${l.x2} ${l.y2 - 4} l6 4 l-6 4 z`} fill="#8c8b84" stroke="none" />
            </g>
          ))}
          {lines.map((l) => (
            <g key={l.key} transform={`translate(${l.mid} ${(l.y1 + l.y2) / 2})`}>
              <rect x={-25} y={-11} width={50} height={22} rx={6} fill="var(--d-card)" />
              <text textAnchor="middle" dy="0.35em" fontSize={13} fill="var(--d-ink-2)">blocks</text>
            </g>
          ))}
        </svg>
        {chain.columns.flatMap((col) =>
          col.map((t) => (
            <Link key={t.id} href={to(t)} className="absolute flex flex-col gap-1 overflow-hidden rounded-xl border p-3 transition-colors hover:border-white/40" style={{ left: at.get(t.id)!.x, top: at.get(t.id)!.y, width: W, height: H, borderColor: "var(--d-line)", background: "var(--d-card-2)" }}>
              <span className="flex items-center justify-between gap-2 text-xs" style={{ color: "var(--d-ink-2)" }}>
                <span className="font-medium tabular-nums">{ticketNumber(t.id)}</span>
                <StatusOf t={t} />
              </span>
              <span className="line-clamp-3 text-sm leading-snug" style={{ color: "#fff" }}>{t.title}</span>
              <span className="sr-only">{chain.edges.filter(([, dest]) => dest === t.id).map(([from]) => `Blocked by ${ticketNumber(from)}.`).join(" ")}</span>
            </Link>
          )),
        )}
      </div>
    </div>
  );
}

export function TicketMap({ tickets }: { tickets: Ticket[] }) {
  const maps = chains(tickets);
  const first = clearFirst(tickets);
  return (
    <>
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
        <Card title="Chains" hint="Read from left to right: the ticket on the left blocks the one its arrow points to, so do the left one first. Closed tickets are left out.">
          {maps.map((c) => <ChainMap key={c.columns[0][0].id} chain={c} />)}
        </Card>
      ) : null}
    </>
  );
}
