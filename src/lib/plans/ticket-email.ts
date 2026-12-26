import { day } from "./items";
import type { Plans } from "./schema";
import { lastAnswer, nextStep, questionOf, said, type Answer } from "./ticket-question";
import { subjectStamp, zonedDate } from "@/lib/dashboard/window";
import { needsText } from "./ticket-summary";
import { DEPENDS, OWNER, PRIORITY, priorityOf, remindersDue, sortTickets, statusText, ticketNumber, type Depends, type Ticket } from "./tickets";

/**
 * The twice-daily email of the most important open tickets and the next step on each. It is built
 * from the private records when it is sent; nothing in it is ever logged or committed.
 */
export type Edition = "morning" | "evening";
export type TicketEmail = { subject: string; html: string; text: string; amp?: string };

/** Enough to act on, short enough to read on a phone. */
export const MAX_TICKETS = 8;
export const MAX_QUESTIONS = 5;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const lines = (s: string) => esc(s).replace(/\r?\n/g, "<br>");
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const PRIORITY_COLOR = ["#b3261e", "#1d1d1f", "#6e6e73"] as const;

const SEVERITY = ["Critical", "Major", "Minor"] as const;
/** Undefined when nobody has set one; those sort as major. */
const severityOf = (t: Ticket) => (t.severity === 0 || t.severity === 1 || t.severity === 2 ? t.severity : undefined);

/** Open and not parked, by priority, then severity, then the tracker's own order. */
const emailTickets = (l: Ticket[]) =>
  sortTickets(l)
    .filter((t) => t.status !== "done" && t.parked !== true)
    .sort((a, b) => priorityOf(a) - priorityOf(b) || (severityOf(a) ?? 1) - (severityOf(b) ?? 1));

const NEXT_LABEL: Record<Ticket["who"], string> = {
  you: "Your next step",
  claude: "Claude’s next step",
  pro: "Next step, for a CA or lawyer",
  both: "Next step, you and Claude",
};

export function buildTicketEmail(plans: Pick<Plans, "issues" | "businesses">, opts: { edition: Edition; now: Date; timeZone: string; origin: string; unreadable?: number; token?: (t: Ticket) => string | null }): TicketEmail {
  const open = emailTickets(plans.issues);
  // The evening email is also the day's digest of reminders: every one that is still up, parked tickets included.
  const reminders = opts.edition === "evening" ? remindersDue(plans.issues, zonedDate(opts.now, opts.timeZone)) : [];
  const rest = open.filter((t) => !reminders.includes(t));
  const top = rest.slice(0, MAX_TICKETS);
  // A question for the reader is worth showing whatever the ticket's priority.
  const asks = rest.slice(MAX_TICKETS).filter((t) => questionOf(t)?.own && !lastAnswer(t)).slice(0, MAX_QUESTIONS);
  const shown = [...reminders, ...top, ...asks];
  const urgent = open.filter((t) => priorityOf(t) === 0).length;
  const yours = open.filter((t) => t.who === "you" || t.who === "both").length;
  const appName = (t: Ticket) => (t.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === t.app)?.name ?? t.app));
  const link = (t: Ticket) => `${opts.origin}/dashboard/tickets/${encodeURIComponent(ticketNumber(t.id))}`;
  const all = `${opts.origin}/dashboard/tickets`;

  const on = (o: Intl.DateTimeFormatOptions) => opts.now.toLocaleDateString("en-GB", { ...o, timeZone: opts.timeZone });
  const date = on({ weekday: "long", day: "numeric", month: "long" });
  const heading = opts.edition === "morning" ? "Top tickets this morning" : "Top tickets this evening";
  const needs = needsText(Object.fromEntries(Object.keys(DEPENDS).map((d) => [d, open.filter((t) => t.status === d).length])) as Record<Depends, number>);
  const summary = open.length ? `${count(open.length, "open ticket")}: ${urgent} urgent, ${yours} needing you.${needs && ` Dependent: ${needs}.`}` : "No open tickets.";
  const more = rest.length - top.length - asks.length;
  const moreText = more > 0 ? `${count(more, "more open ticket")} on the portal.` : "";
  const warning = opts.unreadable ? `${count(opts.unreadable, "record")} couldn’t be read, so a ticket may be missing here.` : "";
  const meta = (t: Ticket) => {
    const severity = severityOf(t);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(said(t.due)) ? day(said(t.due)) : "";
    const remind = reminders.includes(t) && `Reminder for ${day(said(t.remind))}`;
    return [remind, appName(t), statusText(t), severity !== undefined && `${SEVERITY[severity]} severity`, due && `Due ${due}`, said(t.waits) && `Waits on: ${said(t.waits)}`, `Owner: ${OWNER[t.who]}`].filter(Boolean).join(" · ");
  };

  const tokens = new Map(shown.map((t) => [t.id, opts.token?.(t) ?? null]));
  const answerLink = (token: string, a: Answer) => `${opts.origin}/ticket-answer?t=${token}&a=${a}`;
  /** What the buttons answer, and what was already answered. */
  const answered = (t: Ticket) => {
    const last = lastAnswer(t);
    return last ? `You ${last.answer === "approve" ? "approved" : "rejected"} this on ${new Date(last.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: opts.timeZone })}.` : "";
  };
  const ask = (t: Ticket) => {
    const q = questionOf(t);
    return q?.own ? q.text : "";
  };
  const answerText = (t: Ticket) => {
    const token = tokens.get(t.id);
    if (!token) return "";
    return `\n${[ask(t) && `Your yes or no: ${ask(t)}`, answered(t), questionOf(t) && `Approve: ${answerLink(token, "approve")}\nReject: ${answerLink(token, "reject")}`, `Comment: ${answerLink(token, "comment")}`].filter(Boolean).join("\n")}`;
  };

  const REMINDERS = "Reminders";
  const ASKS = "Also waiting for your yes or no";
  const plain = (t: Ticket) => `${ticketNumber(t.id)} (${PRIORITY[priorityOf(t)]}): ${t.title}\n${meta(t)}\n${NEXT_LABEL[t.who]}: ${nextStep(t)}\n${link(t)}${answerText(t)}`;
  const text = [
    `${heading}, ${date}`,
    reminders.length ? REMINDERS : "",
    ...reminders.map(plain),
    summary,
    ...top.map(plain),
    asks.length ? ASKS : "",
    ...asks.map(plain),
    moreText,
    warning,
    `All tickets: ${all}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const button = "display:block;padding:12px 4px;border:1px solid #1d1d1f;border-radius:8px;font-size:15px;line-height:1.2;font-weight:600;text-align:center;text-decoration:none;color:#1d1d1f;background:#fff";
  /** Links to the ticket's own page: opening one records nothing until it is confirmed there. */
  const linkButtons = (t: Ticket, token: string) => {
    const cell = (a: Answer, label: string) => `<td width="33%" style="padding:0 4px 0 0"><a href="${esc(answerLink(token, a))}" style="${button}">${label}</a></td>`;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr>${questionOf(t) ? cell("approve", "Approve") + cell("reject", "Reject") : ""}${cell("comment", "Comment")}${questionOf(t) ? "" : `<td width="67%"></td>`}</tr></table>`;
  };
  /** The same answers as forms, for mail apps that can send them from inside the email. */
  const formButtons = (t: Ticket, token: string) => {
    const form = (a: Answer, inner: string, cls: string) => `<form method="post" action-xhr="${esc(opts.origin)}/api/ticket-answer" class="${cls}"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="answer" value="${a}">${inner}<div submitting>Saving…</div><div submit-success><template type="amp-mustache">{{message}}</template></div><div submit-error><template type="amp-mustache">{{message}}{{^message}}That wasn’t saved. Try again.{{/message}}</template></div></form>`;
    const yesNo = questionOf(t) ? form("approve", `<input type="submit" value="Approve" class="b">`, "h") + form("reject", `<input type="submit" value="Reject" class="b">`, "h") : "";
    return `<div class="f">${yesNo}${form("comment", `<textarea name="note" rows="2" maxlength="2000" required placeholder="Comment" aria-label="Comment on ${esc(ticketNumber(t.id))}"></textarea><input type="submit" value="Post comment" class="b">`, "c")}</div>`;
  };
  const answers = (t: Ticket, amp: boolean) => {
    const token = tokens.get(t.id);
    if (!token) return "";
    const line = (s: string) => `<div style="margin-top:2px;font-size:15px;line-height:1.5;color:#1d1d1f">${lines(s)}</div>`;
    return `${ask(t) ? `<div style="margin-top:12px;font-size:13px;font-weight:600;color:#1d1d1f">Your yes or no</div>${line(ask(t))}` : ""}${answered(t) ? `<div style="margin-top:12px;font-size:13px;font-weight:600;color:#1d1d1f">${esc(answered(t))}</div>` : ""}
${amp ? formButtons(t, token) : linkButtons(t, token)}`;
  };

  const card = (t: Ticket, amp: boolean) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;background:#fff;border:1px solid #e5e5ea;border-radius:12px"><tr><td style="padding:16px">
<div style="font-size:13px;line-height:1.4;color:#6e6e73"><a href="${esc(link(t))}" style="color:#0b57d0;font-weight:600;text-decoration:none">${esc(ticketNumber(t.id))}</a> &nbsp;<span style="font-weight:600;color:${PRIORITY_COLOR[priorityOf(t)]}">${PRIORITY[priorityOf(t)]}</span></div>
<div style="margin-top:4px;font-size:17px;line-height:1.35;font-weight:600;color:#1d1d1f">${esc(t.title)}</div>
<div style="margin-top:4px;font-size:13px;line-height:1.4;color:#6e6e73">${esc(meta(t))}</div>
<div style="margin-top:12px;font-size:13px;font-weight:600;color:#1d1d1f">${NEXT_LABEL[t.who]}</div>
<div style="margin-top:2px;font-size:15px;line-height:1.5;color:#1d1d1f">${lines(nextStep(t))}</div>
${answers(t, amp)}
</td></tr></table>`;
  const note = (s: string) => (s ? `<p style="margin:16px 0 0;font-size:14px;line-height:1.5;color:#6e6e73">${esc(s)}</p>` : "");

  const subject = `${opts.edition === "morning" ? "Morning" : "Evening"} tickets, ${on({ day: "numeric", month: "short" })}: ${open.length ? `${urgent} urgent, ${open.length} open` : "none open"}${reminders.length ? `, ${count(reminders.length, "reminder")}` : ""}`;
  const body = (amp: boolean) => `<body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif${amp ? "" : ";-webkit-text-size-adjust:100%"}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr><td>
<div style="font-size:14px;color:#6e6e73">${esc(date)}</div>
<h1 style="margin:4px 0 0;font-size:24px;line-height:1.25;color:#1d1d1f">${heading}</h1>
${reminders.length ? `<h2 style="margin:20px 0 0;font-size:18px;line-height:1.3;color:#1d1d1f">${REMINDERS}</h2>${reminders.map((t) => card(t, amp)).join("\n")}<h2 style="margin:28px 0 0;font-size:18px;line-height:1.3;color:#1d1d1f">Top tickets</h2>` : ""}
<p style="margin:8px 0 4px;font-size:15px;line-height:1.5;color:#1d1d1f">${esc(summary)}</p>
${top.map((t) => card(t, amp)).join("\n")}
${asks.length ? `<h2 style="margin:28px 0 0;font-size:18px;line-height:1.3;color:#1d1d1f">${ASKS}</h2>` : ""}
${asks.map((t) => card(t, amp)).join("\n")}
${note(moreText)}${note(warning)}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr><td style="border-radius:8px;background:#1d1d1f"><a href="${esc(all)}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;color:#fff;text-decoration:none">Open all tickets</a></td></tr></table>
${note(shown.some((t) => tokens.get(t.id)) ? "The answer buttons work without signing in, so anyone you forward this email to could answer for you." : "")}
</td></tr></table></td></tr></table></body></html>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
${body(false)}`;
  const amp = `<!doctype html><html ⚡4email data-css-strict><head><meta charset="utf-8"><script async src="https://cdn.ampproject.org/v0.js"></script><script async custom-element="amp-form" src="https://cdn.ampproject.org/v0/amp-form-0.1.js"></script><script async custom-template="amp-mustache" src="https://cdn.ampproject.org/v0/amp-mustache-0.2.js"></script><style amp4email-boilerplate>body{visibility:hidden}</style><style amp-custom>
.f{margin-top:12px;font-size:14px;line-height:1.5;color:#1d1d1f}
.h{display:inline-block;width:48%;margin-right:1%;vertical-align:top}
.c{margin-top:12px}
.b{width:100%;padding:12px 4px;border:1px solid #1d1d1f;border-radius:8px;background:#fff;color:#1d1d1f;font-size:15px;font-weight:600}
textarea{box-sizing:border-box;width:100%;margin-bottom:8px;padding:10px;border:1px solid #8e8e93;border-radius:8px;font-family:inherit;font-size:16px}
</style></head>
${body(true)}`;
  return { subject, html, text, ...(shown.some((t) => tokens.get(t.id)) ? { amp } : {}) };
}

/** Sent in place of the list when the tickets can't be read. */
export const ticketsUnreadEmail = (origin: string, now: Date, timeZone: string): TicketEmail => ({
  subject: `Tickets couldn't be read, ${subjectStamp(now, timeZone)}`,
  text: `The tickets couldn't be read just now, so there is no list this time. See ${origin}/dashboard/tickets`,
  html: `<p style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">The tickets couldn't be read just now, so there is no list this time. <a href="${origin}/dashboard/tickets">Open the tickets page</a>.</p>`,
});
