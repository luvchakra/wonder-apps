import { subjectStamp } from "@/lib/dashboard/window";
import type { Added } from "./changes";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
type Opts = { added: Added[]; now: Date; timeZone: string; origin: string };

function build(m: { subject: string; heading: string; intro: string; added: Added[]; href: string; button: string }) {
  const line = (a: Added) => `${a.what}${a.n > 1 ? ` × ${a.n}` : ""}`;
  return {
    subject: m.subject,
    text: `${m.heading}\n\n${m.intro}\n${m.added.map((a) => `- ${line(a)}`).join("\n")}\n\n${m.button}: ${m.href}`,
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:460px;margin:0 auto;padding:32px 24px;color:#111">
<h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">${esc(m.heading)}</h1>
<p style="font-size:15px;line-height:1.5;color:#444;margin:0 0 8px">${esc(m.intro)}</p>
<ul style="font-size:15px;line-height:1.6;margin:0 0 24px;padding-left:20px">${m.added.map((a) => `<li>${esc(line(a))}</li>`).join("")}</ul>
<a href="${esc(m.href)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:999px">${esc(m.button)}</a>
</div>`,
  };
}

const total = (l: Added[]) => l.reduce((s, a) => s + a.n, 0);

/** The time in the subject keeps two emails apart in Gmail. */
export function newAccountsEmail(app: string, { added, now, timeZone, origin }: Opts) {
  const n = total(added);
  const heading = n === 1 ? `New account on ${app}` : `${n} new accounts on ${app}`;
  return build({ subject: `${heading}, ${subjectStamp(now, timeZone)}`, heading, intro: n === 1 ? "Where this person came from:" : "Where they came from:", added, href: `${origin}/dashboard/marketing/members`, button: "See new members" });
}

export function toolUseEmail({ added, now, timeZone, origin }: Opts) {
  const names = [...new Set(added.map((a) => a.what.replace(/: (file opened|result saved)$/, "")))];
  const heading = names.length === 1 ? `Someone used ${names[0]}` : `${names.length} tools were used`;
  return build({ subject: `${heading} on WonderApps, ${subjectStamp(now, timeZone)}`, heading, intro: "Since the last check on wonderapps.biz:", added, href: `${origin}/dashboard/wonderapps`, button: "See how the site is used" });
}
