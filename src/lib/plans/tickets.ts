import type { RecordOf } from "./schema";

/**
 * Tickets are the plan records in `issues`. The record id is the ticket number in lower case
 * ("ark-11" is ARK-11): the app's id, then the next free number for that app.
 */
export type Ticket = RecordOf<"issues">;
export type Activity = NonNullable<Ticket["activity"]>[number];

export const STATUS = { todo: "To do", doing: "Working on it", waiting: "Waiting", done: "Done" } as const;
export const OWNER = { you: "You", claude: "Claude", pro: "CA or lawyer", both: "You and Claude" } as const;
export const TYPE = { bug: "Bug", feature: "Feature request", task: "Task" } as const;
export const PRIORITY = ["Urgent", "Normal", "Low"] as const;

export const ticketNumber = (id: string) => id.toUpperCase();
export const priorityOf = (t: Pick<Ticket, "pri">) => (t.pri === 0 || t.pri === 2 ? t.pri : 1);

/** The first number after the highest one this app has used. Numbers are never reused. */
export function nextNumber(app: string, ids: string[]): number {
  const used = ids.map((id) => (id.startsWith(`${app}-`) ? id.slice(app.length + 1) : "")).filter((n) => /^\d{1,6}$/.test(n));
  return Math.max(0, ...used.map(Number)) + 1;
}
export const ticketId = (app: string, n: number) => `${app}-${String(n).padStart(2, "0")}`;

/** One line per change, for the ticket's history. Long texts are named, not repeated: every version is kept in the database. */
export function describeChange(before: Ticket, patch: Partial<Ticket>): string {
  const out: string[] = [];
  const moved = (label: string, from: string, to: string) => from !== to && out.push(`${label}: ${from} → ${to}`);
  if (patch.status) moved("Status", STATUS[before.status], STATUS[patch.status]);
  if (patch.pri !== undefined) moved("Priority", PRIORITY[priorityOf(before)], PRIORITY[priorityOf(patch)]);
  if (patch.type) moved("Type", before.type ? TYPE[before.type] : "Not set", TYPE[patch.type]);
  if (patch.who) moved("Owner", OWNER[before.who], OWNER[patch.who]);
  if (patch.title !== undefined && patch.title !== before.title) out.push("Title changed");
  if (patch.fix !== undefined && patch.fix !== (before.fix ?? "")) out.push("What needs doing changed");
  if (patch.why !== undefined && patch.why !== (before.why ?? "")) out.push("Why it matters changed");
  return out.join(". ");
}

/** Open before done, then by priority, then the most recently changed. */
export const sortTickets = (l: Ticket[]) =>
  [...l].sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || priorityOf(a) - priorityOf(b) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));

/** The ticket as plain text, to hand to the app's developers. Names nobody. */
export function ticketText(t: Ticket, appName: string): string {
  const comments = (t.activity ?? []).filter((a) => a.kind === "comment");
  return [
    `${ticketNumber(t.id)}: ${t.title}`,
    [`App: ${appName}`, t.type && `Type: ${TYPE[t.type]}`, `Priority: ${PRIORITY[priorityOf(t)]}`, `Status: ${STATUS[t.status]}`].filter(Boolean).join("\n"),
    t.fix && `What needs doing:\n${t.fix}`,
    t.why && `Why it matters:\n${t.why}`,
    comments.length && `Comments:\n${comments.map((c) => `- ${c.text}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
