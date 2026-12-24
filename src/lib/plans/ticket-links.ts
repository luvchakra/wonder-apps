import { priorityOf, sortTickets, ticketNumber, type Ticket } from "./tickets";

/**
 * How tickets hold each other up. A ticket lists what blocks it (`blockedBy`); what it blocks is
 * worked out from the others, so the two sides can never disagree. `related` is stored on one
 * ticket and shown on both. A blocker that is done no longer blocks.
 */
const isOpen = (t: Ticket) => t.status !== "done";
const order = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export const blockersOf = (t: Ticket, all: Ticket[]) => all.filter((x) => t.blockedBy?.includes(x.id));
export const openBlockersOf = (t: Ticket, all: Ticket[]) => (isOpen(t) ? blockersOf(t, all).filter(isOpen) : []);
export const blockedByThis = (t: Ticket, all: Ticket[]) => all.filter((x) => x.blockedBy?.includes(t.id));
export const relatedTo = (t: Ticket, all: Ticket[]) => all.filter((x) => x.id !== t.id && (t.related?.includes(x.id) || x.related?.includes(t.id)));

/** Every open ticket that can't finish until this one does, directly or through others. */
export function heldUpBy(t: Ticket, all: Ticket[]): Ticket[] {
  const seen = new Set<string>([t.id]);
  const out: Ticket[] = [];
  for (const queue = [t]; queue.length; )
    for (const x of blockedByThis(queue.shift()!, all))
      if (isOpen(x) && !seen.has(x.id)) {
        seen.add(x.id);
        out.push(x);
        queue.push(x);
      }
  return out;
}

/** Why these links can't be saved on the ticket, or null when they can. */
export function linkProblem(id: string, links: { blockedBy?: string[]; related?: string[] }, all: Ticket[]): string | null {
  for (const x of [...(links.blockedBy ?? []), ...(links.related ?? [])]) {
    if (x === id) return "A ticket can't be linked to itself.";
    if (!all.some((t) => t.id === x)) return `There is no ticket ${ticketNumber(x)}.`;
  }
  const seen = new Set<string>();
  for (const queue = [...(links.blockedBy ?? [])]; queue.length; ) {
    const x = queue.pop()!;
    if (x === id) return "That would make a loop: the two tickets would wait for each other.";
    if (seen.has(x)) continue;
    seen.add(x);
    queue.push(...(all.find((t) => t.id === x)?.blockedBy ?? []));
  }
  return null;
}

export type Chain = { columns: Ticket[][]; edges: [from: string, to: string][] };

/** The open tickets that block each other, as separate chains. Every ticket stands to the right of all the ones it waits on. */
export function chains(all: Ticket[]): Chain[] {
  const edges = all.flatMap((t) => openBlockersOf(t, all).map((b): [string, string] => [b.id, t.id]));
  const byId = new Map(all.map((t) => [t.id, t]));
  const near = new Map<string, string[]>();
  for (const [a, b] of edges) {
    near.set(a, [...(near.get(a) ?? []), b]);
    near.set(b, [...(near.get(b) ?? []), a]);
  }
  const level = new Map<string, number>();
  const depth = (id: string, path: string[] = []): number => {
    const known = level.get(id);
    if (known !== undefined) return known;
    if (path.includes(id)) return 0; // a loop can only come from outside the site; draw it rather than hang
    const n = Math.max(-1, ...edges.filter(([, to]) => to === id).map(([from]) => depth(from, [...path, id]))) + 1;
    level.set(id, n);
    return n;
  };
  const done = new Set<string>();
  const out: Chain[] = [];
  for (const start of [...near.keys()].sort(order)) {
    if (done.has(start)) continue;
    const ids = [start];
    done.add(start);
    for (let i = 0; i < ids.length; i++)
      for (const n of near.get(ids[i])!)
        if (!done.has(n)) {
          done.add(n);
          ids.push(n);
        }
    const mine = edges.filter(([a]) => ids.includes(a));
    // Draw each ticket right before the first one that waits for it, so lines don't run behind others.
    for (const id of ids.sort((a, b) => depth(b) - depth(a))) {
      const next = mine.filter(([from]) => from === id).map(([, dest]) => depth(dest));
      if (next.length) level.set(id, Math.max(0, Math.min(...next) - 1));
    }
    const placed: Ticket[][] = [];
    for (const t of sortTickets(ids.map((id) => byId.get(id)!))) (placed[depth(t.id)] ??= []).push(t);
    const columns = placed.filter(Boolean);
    // Put each ticket near the ones it waits on, so the lines cross less.
    for (let c = 1; c < columns.length; c++) {
      const row = (t: Ticket) => {
        const rows = mine.filter(([, to]) => to === t.id).flatMap(([from]) => columns.slice(0, c).map((l) => l.findIndex((x) => x.id === from))).filter((r) => r >= 0);
        return rows.reduce((s, r) => s + r, 0) / (rows.length || 1);
      };
      columns[c] = columns[c].map((t) => ({ t, r: row(t) })).sort((a, b) => a.r - b.r).map((x) => x.t);
    }
    out.push({ columns, edges: mine });
  }
  const size = (c: Chain) => c.columns.flat().length;
  const urgent = (c: Chain) => Math.min(...c.columns.flat().map(priorityOf));
  return out.sort((a, b) => urgent(a) - urgent(b) || size(b) - size(a));
}

/** Open tickets nothing blocks that hold others up, the ones holding up the most first. */
export const clearFirst = (all: Ticket[]) =>
  sortTickets(all.filter((t) => isOpen(t) && !openBlockersOf(t, all).length))
    .map((t) => ({ t, holds: heldUpBy(t, all) }))
    .filter((x) => x.holds.length)
    .sort((a, b) => b.holds.length - a.holds.length);
