import type { RecordOf } from "./schema";

/**
 * Tickets are the plan records in `issues`. The record id is the ticket number in lower case
 * ("ark-11" is ARK-11): the app's id, then the next free number for that app.
 */
export type Ticket = RecordOf<"issues">;
export type Activity = NonNullable<Ticket["activity"]>[number];

/** Whose input a ticket needs first. Each one is a status of its own. */
export const DEPENDS = {
  you: "Dependent on you",
  lawyer: "Dependent on lawyer",
  accountant: "Dependent on accountant",
  company: "Dependent on outside company",
  customer: "Dependent on a customer",
  check: "Waiting for a check",
} as const;
export type Depends = keyof typeof DEPENDS;
/** `waiting`: the app's own project was asked and hasn't started. */
export const STATUS = { todo: "To do", doing: "In progress", waiting: "Waiting on the app", ...DEPENDS, done: "Done" } as const;
/** Tasks say only that they wait; whose input is needed is for tickets. */
export const TASK_STATUS = { todo: STATUS.todo, doing: STATUS.doing, waiting: "Waiting", done: STATUS.done } as const;
/** The status in words. A parked ticket still says whose input it needs. */
export const statusText = (t: Pick<Ticket, "status" | "parked">) => (t.status === "done" || !t.parked ? STATUS[t.status] : Object.hasOwn(DEPENDS, t.status) ? `Parked, ${STATUS[t.status].toLowerCase()}` : "Parked");
export const OWNER = { you: "You", claude: "Claude", pro: "CA or lawyer", both: "You and Claude" } as const;
export const TYPE = { bug: "Bug", feature: "Feature request", task: "Task" } as const;
export const PRIORITY = ["Urgent", "Normal", "Low"] as const;
/** How bad the problem is, whatever its place in the queue. Older tickets may have none. */
export const SEVERITY = ["Critical", "Major", "Minor"] as const;

export const ticketNumber = (id: string) => id.toUpperCase();
export const priorityOf = (t: Pick<Ticket, "pri">) => (t.pri === 0 || t.pri === 2 ? t.pri : 1);
export const severityOf = (t: Pick<Ticket, "severity">) => (t.severity === undefined ? "Not set" : SEVERITY[t.severity]);
export const commentsOf = (t: Pick<Ticket, "activity">) => (t.activity ?? []).filter((a) => a.kind === "comment");
export const historyOf = (t: Pick<Ticket, "activity">) => (t.activity ?? []).filter((a) => a.kind === "change");

/** The first number after the highest one this app has used. Numbers are never reused. */
export function nextNumber(app: string, ids: string[]): number {
  const used = ids.map((id) => (id.startsWith(`${app}-`) ? id.slice(app.length + 1) : "")).filter((n) => /^\d{1,6}$/.test(n));
  return Math.max(0, ...used.map(Number)) + 1;
}
export const ticketId = (app: string, n: number) => `${app}-${String(n).padStart(2, "0")}`;

const clip = (s: string) => (s.length > 300 ? `${s.slice(0, 299)}…` : s);
const quote = (s: string | undefined) => (s ? `“${clip(s)}”` : "empty");
const numbers = (ids: string[] | undefined) => (ids?.length ? ids.map(ticketNumber).join(", ") : "none");
const TEXTS = { title: "Title", next: "Next step", waits: "Waiting on", ask: "Yes or no question", area: "Area", fix: "Details", why: "Problem and why it matters" } as const;

/** What changed, from and to, for the ticket's audit history. Long texts are cut: every version is kept in full in the database. */
export function describeChange(before: Ticket, patch: Partial<Ticket>): string {
  const out: string[] = [];
  const moved = (label: string, from: string, to: string) => from !== to && out.push(`${label}: ${from} → ${to}`);
  if (patch.status) moved("Status", STATUS[before.status], STATUS[patch.status]);
  if (patch.pri !== undefined) moved("Priority", PRIORITY[priorityOf(before)], PRIORITY[priorityOf(patch)]);
  if (patch.type) moved("Type", before.type ? TYPE[before.type] : "Not set", TYPE[patch.type]);
  if (patch.who) moved("Owner", OWNER[before.who], OWNER[patch.who]);
  if (patch.severity !== undefined) moved("Severity", severityOf(before), severityOf(patch));
  if (patch.parked !== undefined) moved("Parked", before.parked ? "Yes" : "No", patch.parked ? "Yes" : "No");
  if (patch.start !== undefined) moved("Start", before.start || "No date", patch.start || "No date");
  if (patch.due !== undefined) moved("Due", before.due || "No date", patch.due || "No date");
  if (patch.remind !== undefined) moved("Reminder", before.remind || "None", patch.remind || "None");
  if (patch.blockedBy) moved("Blocked by", numbers(before.blockedBy), numbers(patch.blockedBy));
  if (patch.after) moved("Waits for, on the go-live chart", before.after?.join(", ") || "none", patch.after.join(", ") || "none");
  if (patch.related) moved("Related to", numbers(before.related), numbers(patch.related));
  for (const k of Object.keys(TEXTS) as (keyof typeof TEXTS)[]) {
    const to = patch[k];
    if (to !== undefined && to !== (before[k] ?? "")) out.push(`${TEXTS[k]}: ${quote(before[k])} → ${quote(to)}`);
  }
  return out.join("\n");
}

/** Tickets whose reminder day has come, oldest first. Parked ones count; closing a ticket or clearing the date ends its reminder. `today` is YYYY-MM-DD. */
export const remindersDue = (l: Ticket[], today: string) =>
  sortTickets(l.filter((t) => t.status !== "done" && t.remind && t.remind <= today)).sort((a, b) => a.remind!.localeCompare(b.remind!));

export const SORTS = { priority: "Priority", severity: "Severity", due: "Due date", updated: "Last changed", number: "Number" } as const;
export type Sort = keyof typeof SORTS;

const sev = (t: Ticket) => t.severity ?? 3;
const newest = (a: Ticket, b: Ticket) => b.updatedAt.localeCompare(a.updatedAt);
const BY: Record<Sort, (a: Ticket, b: Ticket) => number> = {
  priority: (a, b) => priorityOf(a) - priorityOf(b) || sev(a) - sev(b) || newest(a, b),
  severity: (a, b) => sev(a) - sev(b) || priorityOf(a) - priorityOf(b) || newest(a, b),
  due: (a, b) => (a.due || "9999").localeCompare(b.due || "9999") || BY.priority(a, b),
  updated: newest,
  number: () => 0,
};
const rank = (t: Ticket) => (t.status === "done" ? 2 : t.parked ? 1 : 0);

/** Open first, then parked, then done; within each, the chosen order. */
export const sortTickets = (l: Ticket[], by: Sort = "priority") => [...l].sort((a, b) => rank(a) - rank(b) || BY[by](a, b) || a.id.localeCompare(b.id, "en", { numeric: true }));

/** The ticket as plain text, to hand to the app's developers. Names nobody. */
export function ticketText(t: Ticket, appName: string): string {
  const comments = commentsOf(t);
  return [
    `${ticketNumber(t.id)}: ${t.title}`,
    [`App: ${appName}`, t.type && `Type: ${TYPE[t.type]}`, `Priority: ${PRIORITY[priorityOf(t)]}`, t.severity !== undefined && `Severity: ${severityOf(t)}`, t.area && `Area: ${t.area}`, t.due && `Due: ${t.due}`, `Status: ${statusText(t)}`, t.blockedBy?.length && `Blocked by: ${numbers(t.blockedBy)}`, t.related?.length && `Related to: ${numbers(t.related)}`].filter(Boolean).join("\n"),
    t.why && `Problem and why it matters:\n${t.why}`,
    t.next && `Next step:\n${t.next}`,
    t.fix && `Details:\n${t.fix}`,
    comments.length && `Comments:\n${comments.map((c) => `- ${c.text}${c.file ? " (has a screenshot)" : ""}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The tickets for a page that lists them: how many comments each has, without the comments and the history, which are most of the data. */
export const forList = (l: Ticket[]): Ticket[] => l.map((t) => ({ ...t, activity: (t.activity ?? []).filter((a) => a.kind === "comment").map((a) => ({ at: a.at, by: "", kind: a.kind, text: "" })) }));
