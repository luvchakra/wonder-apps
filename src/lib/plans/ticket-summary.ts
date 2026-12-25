import { openBlockersOf } from "./ticket-links";
import { sortTickets, STATUS, type Ticket } from "./tickets";

/** Where a ticket stands, counted once: a parked ticket is Parked whatever its status says, unless it is done. */
export const STANDS = { todo: STATUS.todo, doing: STATUS.doing, waiting: STATUS.waiting, lawyer: STATUS.lawyer, parked: "Parked", done: STATUS.done } as const;
export type Stand = keyof typeof STANDS;
export const standOf = (t: Pick<Ticket, "status" | "parked">): Stand => (t.status !== "done" && t.parked ? "parked" : t.status);

/** What a move to this column of the board changes on the ticket. */
export const moveTo = (t: Pick<Ticket, "status">, stand: Stand) => (stand !== "parked" ? { status: stand, parked: false } : t.status === "done" ? { status: "todo" as const, parked: true } : { parked: true });

const isOpen = (t: Ticket) => t.status !== "done";
const DAY = 24 * 60 * 60_000;

/** Everything the summary says, worked out from the tickets as they are now. */
export function summarize(all: Ticket[], apps: { id: string; name: string }[], now = Date.now()) {
  const count = (l: Ticket[]) => Object.fromEntries((Object.keys(STANDS) as Stand[]).map((s) => [s, l.filter((t) => standOf(t) === s).length])) as Record<Stand, number>;
  const mine = (t: Ticket) => isOpen(t) && (t.who === "you" || t.who === "both");
  const recently = (t: Ticket, found: (text: string) => boolean) => (t.activity ?? []).some((a) => a.kind === "change" && now - Date.parse(a.at) < DAY && found(a.text));
  return {
    open: all.filter(isOpen).length,
    total: count(all),
    apps: apps.map((a) => ({ ...a, n: count(all.filter((t) => t.app === a.id)) })).filter((a) => Object.values(a.n).some(Boolean)),
    blocked: all.filter((t) => openBlockersOf(t, all).length).length,
    you: sortTickets(all.filter((t) => mine(t) && !t.parked)),
    youParked: all.filter((t) => mine(t) && t.parked).length,
    critical: sortTickets(all.filter((t) => isOpen(t) && t.severity === 0)),
    added: all.filter((t) => recently(t, (x) => x === "Ticket created")).length,
    closed: all.filter((t) => !isOpen(t) && recently(t, (x) => x.includes(`→ ${STATUS.done}`))).length,
  };
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The same in a few plain sentences. */
export function summaryText(s: ReturnType<typeof summarize>): string {
  const n = s.total;
  return [
    `${many(s.open, "ticket is", "tickets are")} open and ${n.done} ${n.done === 1 ? "is" : "are"} done.`,
    `Of the open ones, ${n.doing} ${n.doing === 1 ? "is" : "are"} in progress, ${n.waiting} ${n.waiting === 1 ? "is" : "are"} waiting for someone, ${n.lawyer ? `${n.lawyer} ${n.lawyer === 1 ? "depends" : "depend"} on a lawyer, ` : ""}${n.todo} ${n.todo === 1 ? "hasn't" : "haven't"} started and ${n.parked} ${n.parked === 1 ? "is" : "are"} parked.`,
    s.blocked ? `${many(s.blocked, "ticket is", "tickets are")} blocked by another ticket.` : "",
    s.added || s.closed ? `In the last 24 hours, ${s.added} ${s.added === 1 ? "was" : "were"} added and ${s.closed} ${s.closed === 1 ? "was" : "were"} closed.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
