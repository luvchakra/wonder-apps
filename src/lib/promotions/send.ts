import "server-only";
import { countSent } from "@/lib/emails/store";
import { checkMailbox, sendMail, type Mailbox } from "@/lib/mailer";
import { render, usesOrg } from "./render";
import { claim, finish, readForSending, type StoredBrand, type StoredWording } from "./store";

/** The shared promotional mailbox is a Gmail one. The host can be changed for a local test only. */
const via = (address: string, password: string): Mailbox => ({
  host: process.env.PROMO_SMTP_HOST || "smtp.gmail.com",
  port: Number.parseInt(process.env.PROMO_SMTP_PORT || "465", 10),
  user: address,
  pass: password,
});

/** Google shows an app password in four groups; the spaces aren't part of it. */
export const cleanPassword = (s: string) => s.replace(/\s+/g, "");
export const tryMailbox = (address: string, password: string) => checkMailbox(via(address, password));

export type Outcome = "sent" | "failed" | "unknown" | "no_contact" | "already" | "enough" | "limit" | "stopped";
/** `copy`: whether the separate copy for review went out; absent when none is asked for. */
export type SendResult = { outcome: Outcome; error?: string; copy?: boolean };

function message(w: StoredWording, b: StoredBrand, from: string, to: string, org: string, mark = "") {
  const [, type, data] = /^data:image\/(png|jpeg);base64,(.+)$/.exec(b.logo) ?? [];
  const m = render(w, b, org, data ? "cid:logo@promotions" : "", w.id);
  return {
    to: [to],
    from: { name: b.name, address: from },
    subject: mark ? `[${mark}] ${m.subject}` : m.subject,
    html: m.html,
    text: m.text,
    attachments: data ? [{ filename: `logo.${type === "png" ? "png" : "jpg"}`, content: Buffer.from(data, "base64"), contentType: `image/${type}`, cid: "logo@promotions", contentDisposition: "inline" as const }] : [],
    headers: { "List-Unsubscribe": `<mailto:${from}?subject=no%20thanks>` },
  };
}

const NO_MAILBOX = "The mailbox isn't connected yet. Add its app password under Mailbox.";
const NO_BRAND = "This app's branding hasn't been saved yet. Check it under Branding and save it first.";
const GONE = "That email isn't here any more. Reload the page.";

/** One copy to the signed-in person, and to the address that gets the copies. Allowed while an app is on hold, and not counted. */
export async function sendTest(id: string, to: string): Promise<SendResult> {
  const s = await readForSending(id);
  if (!s) return { outcome: "stopped", error: GONE };
  if (!s.brand.version) return { outcome: "stopped", error: NO_BRAND };
  if (!s.mailbox) return { outcome: "stopped", error: NO_MAILBOX };
  const { copyTo } = s.mailbox;
  const tos = copyTo && copyTo.toLowerCase() !== to.toLowerCase() ? [to, copyTo] : [to];
  const r = await sendMail({ ...message(s.wording, s.brand, s.mailbox.address, to, "Your organisation", "Test"), to: tos, via: via(s.mailbox.address, s.mailbox.password) });
  return r.ok ? { outcome: "sent" } : { outcome: "failed", error: r.refused ? "Google refused the mailbox's password. Make a new app password and save it under Mailbox." : "The email wasn't accepted. Try again in a minute." };
}

/** One email to one person. "stopped" and "limit" mean the rest of the list must not be tried. */
export async function sendOne(a: { id: string; version: number; brandVersion: number; to: string; org: string }, actor: string): Promise<SendResult> {
  const s = await readForSending(a.id);
  if (!s) return { outcome: "stopped", error: GONE };
  if (s.wording.version !== a.version || s.brand.version !== a.brandVersion) return { outcome: "stopped", error: "The wording or branding was changed since you opened this page. Reload and check it before sending." };
  if (s.brand.hold) return { outcome: "stopped", error: `${s.brand.name} is on hold, so nothing can be sent for it.` };
  if (!s.brand.version) return { outcome: "stopped", error: NO_BRAND };
  if (!s.mailbox) return { outcome: "stopped", error: NO_MAILBOX };
  if (usesOrg(s.wording) && !a.org) return { outcome: "failed", error: "This wording names the organisation, and this line has none." };
  const c = await claim(a.id, s.wording.app, a.to, s.mailbox.daily, actor);
  if (c.outcome !== "ok" || c.send_id === null) return { outcome: c.outcome === "ok" ? "stopped" : c.outcome };
  const r = await sendMail({ ...message(s.wording, s.brand, s.mailbox.address, a.to, a.org), via: via(s.mailbox.address, s.mailbox.password) });
  const outcome = r.ok ? "sent" : r.notSent ? "failed" : "unknown";
  // Without this the row stays "sending", which counts as sent: never a second copy.
  await finish(c.send_id, outcome).catch(() => console.error("[promotions] a result wasn't recorded"));
  if (!r.ok) console.error(`[promotions] ${s.wording.app}: ${outcome}`);
  if (!r.ok && r.refused) return { outcome: "stopped", error: "Google refused the mailbox's password. Make a new app password and save it under Mailbox." };
  if (outcome !== "sent" || !s.mailbox.copyTo) return { outcome };
  // Its own email, so the reader can't see it. A copy that fails never changes what happened to the real one.
  const copy = await sendMail({ ...message(s.wording, s.brand, s.mailbox.address, s.mailbox.copyTo, a.org, `Copy of the email to ${a.to}`), via: via(s.mailbox.address, s.mailbox.password) });
  if (copy.ok) await countSent("promo-copy");
  return { outcome, copy: copy.ok };
}
