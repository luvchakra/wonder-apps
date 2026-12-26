import "server-only";
import nodemailer from "nodemailer";
import { site } from "@/content/site";

/** `refused`: the mailbox's password wasn't accepted. `notSent`: the email certainly didn't leave. */
export type MailResult = { ok: true } | { ok: false; reason: string; refused?: boolean; notSent?: boolean };
export type Mailbox = { host: string; port: number; user: string; pass: string };

/**
 * The one place that sends email: the contact form, dashboard sign-in links and newsletters, and,
 * through its own mailbox (`via`), promotional email (src/lib/promotions/).
 * GoDaddy Workspace Email over SMTP, signed in as the WonderApps mailbox (connect@wonderapps.biz).
 * GoDaddy only relays mail whose From is the signed-in mailbox, so the sender defaults to it.
 */
const smtp = (): Mailbox => ({
  host: process.env.SMTP_HOST || "smtpout.secureserver.net",
  port: Number.parseInt(process.env.SMTP_PORT || "465", 10),
  user: process.env.SMTP_USER || site.contactEmail,
  pass: process.env.SMTP_PASS || "",
});

/** Whether a password is set; host, port and mailbox have working defaults. */
export const mailConfigured = () => smtp().pass.length > 0;

/** The From line: CONTACT_FROM if set, otherwise the signed-in mailbox. */
export const defaultFrom = () => process.env.CONTACT_FROM || `WonderApps <${smtp().user}>`;

/** The connection failed before the server greeted us, so nothing was sent and a second try can't make a duplicate. */
function neverConnected(e: unknown): boolean {
  const { code, timeoutType } = e as { code?: string; timeoutType?: string };
  return timeoutType === "CONNECT_TIMEOUT" || timeoutType === "GREETING_TIMEOUT" || code === "EDNS";
}

const transportFor = ({ host, port, user, pass }: Mailbox) =>
  nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    // Fail fast inside a serverless function rather than hang until the platform kills it.
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 20_000,
  });

const failure = (e: unknown): MailResult => {
  const code = (e as { code?: string } | null)?.code;
  return {
    ok: false,
    reason: e instanceof Error ? e.message : "send failed",
    refused: code === "EAUTH",
    notSent: neverConnected(e) || code === "EAUTH" || code === "EENVELOPE" || code === "EMESSAGE",
  };
};

/** Signs in and out without sending anything. */
export async function checkMailbox(box: Mailbox): Promise<MailResult> {
  try {
    await transportFor(box).verify();
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

export async function sendMail(opts: {
  to: string[];
  subject: string;
  text: string;
  html: string;
  /** The AMP for Email version, for mail apps that can show forms. Others show `html`. */
  amp?: string;
  from?: string | { name: string; address: string };
  replyTo?: string;
  /** A stable id for the message (e.g. one newsletter per period), so a repeat shows as the same email. */
  messageKey?: string;
  attachments?: { filename: string; content: Buffer; contentType: string; cid: string; contentDisposition: "inline" }[];
  headers?: Record<string, string>;
  /** Another mailbox than the site's own. */
  via?: Mailbox;
}): Promise<MailResult> {
  const box = opts.via ?? smtp();
  const { user, pass } = box;
  if (!pass) return { ok: false, reason: "SMTP_PASS is not set" };
  try {
    const transport = transportFor(box);
    const message = {
      from: opts.from || defaultFrom(),
      to: opts.to,
      replyTo: opts.replyTo,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
      amp: opts.amp,
      attachments: opts.attachments,
      headers: opts.headers,
      messageId: opts.messageKey ? `<${opts.messageKey.replace(/[^\w.-]/g, "-")}@${user.split("@")[1] ?? "wonderapps.biz"}>` : undefined,
    };
    try {
      await transport.sendMail(message);
    } catch (e) {
      if (!neverConnected(e)) throw e;
      console.warn("[mail] the mail server didn't answer; trying once more.");
      await transport.sendMail(message);
    }
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}
