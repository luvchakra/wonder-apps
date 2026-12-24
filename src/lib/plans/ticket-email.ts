import { day } from "./items";
import type { Plans } from "./schema";
import { OWNER, PRIORITY, STATUS, priorityOf, sortTickets, ticketNumber, type Ticket } from "./tickets";

/**
 * The twice-daily email of the most important open tickets and the next step on each. It is built
 * from the private records when it is sent; nothing in it is ever logged or committed.
 */
export type Edition = "morning" | "evening";
export type TicketEmail = { subject: string; html: string; text: string };

/** Enough to act on, short enough to read on a phone. */
export const MAX_TICKETS = 8;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const lines = (s: string) => esc(s).replace(/\r?\n/g, "<br>");
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const PRIORITY_COLOR = ["#b3261e", "#1d1d1f", "#6e6e73"] as const;

const SEVERITY = ["Critical", "Major", "Minor"] as const;
/** Undefined when nobody has set one; those sort as major. */
const severityOf = (t: Ticket) => (t.severity === 0 || t.severity === 1 || t.severity === 2 ? t.severity : undefined);
const said = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Open and not parked, by priority, then severity, then the tracker's own order. */
const emailTickets = (l: Ticket[]) =>
  sortTickets(l)
    .filter((t) => t.status !== "done" && t.parked !== true)
    .sort((a, b) => priorityOf(a) - priorityOf(b) || (severityOf(a) ?? 1) - (severityOf(b) ?? 1));

/** `next` is the ticket's next step; older tickets only say what needs doing. */
const nextStep = (t: Ticket) => said(t.next) || said(t.fix) || "No next step written yet.";

const NEXT_LABEL: Record<Ticket["who"], string> = {
  you: "Your next step",
  claude: "Claude’s next step",
  pro: "Next step, for a CA or lawyer",
  both: "Next step, you and Claude",
};

export function buildTicketEmail(plans: Pick<Plans, "issues" | "businesses">, opts: { edition: Edition; now: Date; timeZone: string; origin: string; unreadable?: number }): TicketEmail {
  const open = emailTickets(plans.issues);
  const top = open.slice(0, MAX_TICKETS);
  const urgent = open.filter((t) => priorityOf(t) === 0).length;
  const yours = open.filter((t) => t.who === "you" || t.who === "both").length;
  const appName = (t: Ticket) => (t.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === t.app)?.name ?? t.app));
  const link = (t: Ticket) => `${opts.origin}/dashboard/tickets/${encodeURIComponent(ticketNumber(t.id))}`;
  const all = `${opts.origin}/dashboard/tickets`;

  const on = (o: Intl.DateTimeFormatOptions) => opts.now.toLocaleDateString("en-GB", { ...o, timeZone: opts.timeZone });
  const date = on({ weekday: "long", day: "numeric", month: "long" });
  const heading = opts.edition === "morning" ? "Top tickets this morning" : "Top tickets this evening";
  const summary = open.length ? `${count(open.length, "open ticket")}: ${urgent} urgent, ${yours} needing you.` : "No open tickets.";
  const more = open.length - top.length;
  const moreText = more > 0 ? `${count(more, "more open ticket")} on the portal.` : "";
  const warning = opts.unreadable ? `${count(opts.unreadable, "record")} couldn’t be read, so a ticket may be missing here.` : "";
  const meta = (t: Ticket) => {
    const severity = severityOf(t);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(said(t.due)) ? day(said(t.due)) : "";
    return [appName(t), STATUS[t.status], severity !== undefined && `${SEVERITY[severity]} severity`, due && `Due ${due}`, said(t.waits) && `Waits on: ${said(t.waits)}`, `Owner: ${OWNER[t.who]}`].filter(Boolean).join(" · ");
  };

  const text = [
    `${heading}, ${date}`,
    summary,
    ...top.map((t) => `${ticketNumber(t.id)} (${PRIORITY[priorityOf(t)]}): ${t.title}\n${meta(t)}\n${NEXT_LABEL[t.who]}: ${nextStep(t)}\n${link(t)}`),
    moreText,
    warning,
    `All tickets: ${all}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const card = (t: Ticket) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;background:#fff;border:1px solid #e5e5ea;border-radius:12px"><tr><td style="padding:16px">
<div style="font-size:13px;line-height:1.4;color:#6e6e73"><a href="${esc(link(t))}" style="color:#0b57d0;font-weight:600;text-decoration:none">${esc(ticketNumber(t.id))}</a> &nbsp;<span style="font-weight:600;color:${PRIORITY_COLOR[priorityOf(t)]}">${PRIORITY[priorityOf(t)]}</span></div>
<div style="margin-top:4px;font-size:17px;line-height:1.35;font-weight:600;color:#1d1d1f">${esc(t.title)}</div>
<div style="margin-top:4px;font-size:13px;line-height:1.4;color:#6e6e73">${esc(meta(t))}</div>
<div style="margin-top:12px;font-size:13px;font-weight:600;color:#1d1d1f">${NEXT_LABEL[t.who]}</div>
<div style="margin-top:2px;font-size:15px;line-height:1.5;color:#1d1d1f">${lines(nextStep(t))}</div>
</td></tr></table>`;
  const note = (s: string) => (s ? `<p style="margin:16px 0 0;font-size:14px;line-height:1.5;color:#6e6e73">${esc(s)}</p>` : "");

  const subject = `${opts.edition === "morning" ? "Morning" : "Evening"} tickets, ${on({ day: "numeric", month: "short" })}: ${open.length ? `${urgent} urgent, ${open.length} open` : "none open"}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden">${esc(summary)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr><td>
<div style="font-size:14px;color:#6e6e73">${esc(date)}</div>
<h1 style="margin:4px 0 0;font-size:24px;line-height:1.25;color:#1d1d1f">${heading}</h1>
<p style="margin:8px 0 4px;font-size:15px;line-height:1.5;color:#1d1d1f">${esc(summary)}</p>
${top.map(card).join("\n")}
${note(moreText)}${note(warning)}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr><td style="border-radius:8px;background:#1d1d1f"><a href="${esc(all)}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;color:#fff;text-decoration:none">Open all tickets</a></td></tr></table>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text };
}
