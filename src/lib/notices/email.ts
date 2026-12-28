import { subjectStamp } from "@/lib/dashboard/window";
import { origin as cameFrom, outcome } from "@/lib/usage/uses";
import type { Added, ToolNews } from "./changes";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
type Opts = { added: Added[]; now: Date; timeZone: string; origin: string };

const list = (lines: string[]) => `<ul style="font-size:15px;line-height:1.6;margin:0 0 16px;padding-left:20px">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
/** `body` is ready-made markup; everything else is escaped here. */
const frame = (heading: string, intro: string, body: string, href: string, button: string) => `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:460px;margin:0 auto;padding:32px 24px;color:#111">
<h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">${esc(heading)}</h1>
<p style="font-size:15px;line-height:1.5;color:#444;margin:0 0 8px">${esc(intro)}</p>
${body}
<a href="${esc(href)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:600;font-size:15px;margin-top:8px;padding:13px 22px;border-radius:999px">${esc(button)}</a>
</div>`;

function build(m: { subject: string; heading: string; intro: string; added: Added[]; href: string; button: string }) {
  const line = (a: Added) => `${a.what}${a.n > 1 ? ` × ${a.n}` : ""}`;
  return {
    subject: m.subject,
    text: `${m.heading}\n\n${m.intro}\n${m.added.map((a) => `- ${line(a)}`).join("\n")}\n\n${m.button}: ${m.href}`,
    html: frame(m.heading, m.intro, list(m.added.map(line)), m.href, m.button),
  };
}

const total = (l: Added[]) => l.reduce((s, a) => s + a.n, 0);

/** The time in the subject keeps two emails apart in Gmail. */
export function newAccountsEmail(app: string, { added, now, timeZone, origin }: Opts) {
  const n = total(added);
  const heading = n === 1 ? `New account on ${app}` : `${n} new accounts on ${app}`;
  return build({ subject: `${heading}, ${subjectStamp(now, timeZone)}`, heading, intro: n === 1 ? "Where this person came from:" : "Where they came from:", added, href: `${origin}/dashboard/marketing/members`, button: "See new members" });
}

const times = (n: number) => (n === 1 ? "once" : `${n} times`);

/** What is known about the use of one tool, one fact per line. */
function toolLines(u: ToolNews): string[] {
  return [
    ...u.groups.map((g) => [outcome(g), cameFrom(g)].filter(Boolean).join(" ")),
    ...(u.after.length ? [`In the same visit, before this: ${[...new Set(u.after)].join(", ")}.`] : []),
    ...(u.apps.length ? [`Then opened: ${[...new Set(u.apps)].join(", ")}.`] : []),
    `This tool was used ${times(u.today)} today and ${times(u.week)} in the last 7 days. ${u.weekSaved ? `A result was saved ${times(u.weekSaved)} in those 7 days.` : "No result was saved in those 7 days."}`,
  ];
}

/** `since` is when the check before this one looked, so the use was between then and now. */
export function toolUseEmail({ news, since, now, timeZone, origin }: { news: ToolNews[]; since: Date; now: Date; timeZone: string; origin: string }) {
  const heading = news.length === 1 ? `Someone used ${news[0].tool}` : `${news.length} tools were used`;
  const show = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...o }).format(d);
  const day = (d: Date) => show(d, { day: "numeric", month: "short" });
  const clock = (d: Date) => show(d, { hour: "numeric", minute: "2-digit", hour12: true });
  const intro = `Between ${clock(since)}${day(since) === day(now) ? "" : `, ${day(since)},`} and ${clock(now)}, ${day(now)}, India time, on wonderapps.biz.`;
  const href = `${origin}/dashboard/wonderapps`;
  const many = news.length > 1;
  return {
    subject: `${heading} on WonderApps, ${subjectStamp(now, timeZone)}`,
    text: `${heading}\n\n${intro}\n\n${news.map((u) => `${many ? `${u.tool}\n` : ""}${toolLines(u).map((l) => `- ${l}`).join("\n")}`).join("\n\n")}\n\nSee how the site is used: ${href}`,
    html: frame(
      heading,
      intro,
      news.map((u) => `${many ? `<h2 style="font-size:17px;margin:16px 0 4px">${esc(u.tool)}</h2>` : ""}${list(toolLines(u))}`).join(""),
      href,
      "See how the site is used",
    ),
  };
}
