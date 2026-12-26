import { dashboardConfig, LOGIN_LINK_TTL_S } from "./config";
import { subjectStamp } from "./window";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** The email that carries a one-time sign-in link. */
export function signInEmail(link: string, now = new Date()) {
  const minutes = Math.round(LOGIN_LINK_TTL_S / 60);
  return {
    subject: `Your WonderApps dashboard sign-in link, ${subjectStamp(now, dashboardConfig.timeZone())}`,
    text: `Sign in to the WonderApps dashboard:\n\n${link}\n\nThe link works for ${minutes} minutes, once, in the browser you asked from. If you didn't ask, ignore this email.`,
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:460px;margin:0 auto;padding:32px 24px;color:#111">
<p style="font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:#6e6e73;margin:0 0 18px">WonderApps</p>
<h1 style="font-size:24px;margin:0 0 12px">Sign in to your dashboard</h1>
<p style="font-size:15px;line-height:1.5;color:#444;margin:0 0 24px">This link works for ${minutes} minutes, in the browser you asked from. If you didn't ask for it, you can ignore this email.</p>
<a href="${esc(link)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:999px">Open the dashboard</a>
</div>`,
  };
}
