import { PRIORITY, STATUS, priorityOf, ticketNumber, type Ticket } from "./tickets";

/**
 * The founder's morning email: the open tickets at the top of the list, each with its next step.
 * Pure: the caller reads the tickets and sends the result.
 */
export const MAX_TICKETS = 8;

/** The fields the tracker adds to a ticket over time; absent on older tickets. */
const field = (t: Ticket, name: string) => (t as Record<string, unknown>)[name];
const nextStep = (t: Ticket) => {
  const next = field(t, "next");
  return (typeof next === "string" && next.trim()) || t.fix?.trim() || "";
};
/** Lower is worse. A ticket without a severity sorts after the ones that have it. */
const severityRank = (t: Ticket) => {
  const s = field(t, "severity");
  return typeof s === "number" ? s : 9;
};
const needsYou = (t: Ticket) => t.who === "you" || t.who === "both";

const ORDER = { doing: 0, todo: 1, waiting: 2, done: 3 } as const;

export const topTickets = (all: Ticket[], max = MAX_TICKETS) =>
  all
    .filter((t) => t.status !== "done")
    .sort((a, b) => priorityOf(a) - priorityOf(b) || severityRank(a) - severityRank(b) || ORDER[a.status] - ORDER[b.status] || a.id.localeCompare(b.id, "en", { numeric: true }))
    .slice(0, max);

/** Short enough to read on a phone: whole sentences where they fit, otherwise whole words. */
export function shorten(s: string, max = 240): string {
  const flat = s.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (sentence > max / 3) return cut.slice(0, sentence + 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.]$/, "")}…`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const CHIP = ["background:#fde8e6;color:#9b1c13", "background:#eeeef1;color:#44444a", "background:#eeeef1;color:#6e6e73"] as const;

export type MorningEmail = { subject: string; html: string; text: string };

export function morningEmail(all: Ticket[], opts: { nameOf: (app: string) => string; origin: string; now: Date; timeZone: string; unreadable?: number }): MorningEmail {
  const { nameOf, origin, now, timeZone, unreadable = 0 } = opts;
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone }).format(now);
  const open = all.filter((t) => t.status !== "done").length;
  const top = topTickets(all);
  const yours = top.filter(needsYou).length;
  const link = `${origin}/dashboard/tickets`;

  const title = top.length ? "Today's top tickets" : "No open tickets";
  const summary = top.length ? `${yours ? `${count(yours, "needs", "need")} you. ` : "None need you. "}${count(open, "ticket is", "tickets are")} open in all.` : "Nothing is waiting this morning.";
  const missed = unreadable ? `${count(unreadable, "record")} couldn't be read, so this list may be missing something.` : "";

  const label = (t: Ticket) => (needsYou(t) ? "Needs you" : "Next step");
  const step = (t: Ticket) => shorten(nextStep(t)) || "No next step written yet.";

  const cards = top
    .map((t) => {
      const p = priorityOf(t);
      const mine = needsYou(t);
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:14px;margin-bottom:12px"><tr><td style="padding:16px 18px 18px">
<div style="font-size:12px;line-height:1.6;color:#6e6e73"><span style="display:inline-block;${CHIP[p]};border-radius:999px;padding:1px 9px;font-weight:600">${PRIORITY[p]}</span>&nbsp; <a href="${esc(`${link}/${ticketNumber(t.id)}`)}" style="color:#6132fd;text-decoration:none;font-weight:600">${esc(ticketNumber(t.id))}</a> · ${esc(nameOf(t.app))} · ${STATUS[t.status]}</div>
<div style="font-size:17px;line-height:1.35;font-weight:700;color:#111;margin-top:8px">${esc(t.title)}</div>
<div style="margin-top:10px;padding-left:12px;border-left:3px solid ${mine ? "#e0a100" : "#6132fd"}">
<div style="font-size:12px;font-weight:600;color:${mine ? "#7a5200" : "#6132fd"}">${label(t)}</div>
<div style="font-size:15px;line-height:1.5;color:#333;margin-top:2px">${esc(step(t))}</div></div>
</td></tr></table>`;
    })
    .join("\n");

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;background:#f2f2f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(summary)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f4"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px">
<tr><td style="background:#0c0c0e;border-radius:18px;padding:22px 20px">
<img src="${esc(origin)}/brands/wonderapps/mark.png" width="34" alt="WonderApps" style="display:block;border:0">
<div style="font-size:13px;color:#a3a29a;margin-top:18px">${esc(day)}</div>
<div style="font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-.02em;color:#fff;margin-top:4px">${title}</div>
<div style="font-size:15px;line-height:1.5;color:#c3c2b7;margin-top:8px">${esc(summary)}</div>
</td></tr>
<tr><td style="padding-top:14px">
${cards}
${missed ? `<p style="font-size:13px;line-height:1.5;color:#7a5200;margin:4px 6px 0">${missed}</p>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:14px 0 10px">
<a href="${esc(link)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:999px">Open all tickets</a>
</td></tr></table>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    `${title}, ${day}`,
    summary,
    ...top.map((t) => `${ticketNumber(t.id)} (${nameOf(t.app)}, ${PRIORITY[priorityOf(t)]}, ${STATUS[t.status]})\n${t.title}\n${label(t)}: ${step(t)}`),
    missed,
    `All tickets: ${link}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { subject: top.length ? `Top tickets, ${day}${yours ? `: ${count(yours, "needs", "need")} you` : ""}` : `No open tickets, ${day}`, html, text };
}
