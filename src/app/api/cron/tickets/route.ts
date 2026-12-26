import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dashboardConfig } from "@/lib/dashboard/config";
import { sendMail } from "@/lib/dashboard/mail";
import { noStore } from "@/lib/dashboard/request-guards";
import { zonedDate } from "@/lib/dashboard/window";
import { readPlans } from "@/lib/plans/store";
import { ticketToken } from "@/lib/plans/ticket-answer";
import { buildTicketEmail, type Edition } from "@/lib/plans/ticket-email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/**
 * Vercel Schedules calls this at 08:00 and 18:00 India time (vercel.json, `schedules`) with
 * `Authorization: Bearer $CRON_SECRET`. It emails the top open tickets to TICKET_EMAIL_TO only.
 * Logs never hold ticket contents or the address.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    console.error("[tickets] CRON_SECRET is missing or too short; refusing to run.");
    return reply(503, { ok: false, error: "Not configured." });
  }
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!same(given, secret)) return reply(401, { ok: false });

  const to = dashboardConfig.ticketRecipients();
  if (!to.length) {
    console.error("[tickets] TICKET_EMAIL_TO is not set.");
    return reply(503, { ok: false, error: "No recipient configured." });
  }

  const edition: Edition = new URL(req.url).searchParams.get("edition") === "evening" ? "evening" : "morning";
  const origin = dashboardConfig.origin();
  const timeZone = dashboardConfig.timeZone();
  const now = new Date();
  const { state, plans, unreadable } = await readPlans();
  const readable = state === "ok";
  // A missing email looks like "nothing to do", so a failed read is said in an email of its own.
  const email = readable
    ? buildTicketEmail(plans, { edition, now, timeZone, origin, unreadable, token: (t) => ticketToken(t, to[0]) })
    : {
        subject: "Tickets couldn't be read",
        text: `The tickets couldn't be read just now, so there is no list this time. See ${origin}/dashboard/tickets`,
        html: `<p style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">The tickets couldn't be read just now, so there is no list this time. <a href="${origin}/dashboard/tickets">Open the tickets page</a>.</p>`,
      };
  // The same edition on the same day keeps one Message-ID, so a repeated call shows as one email.
  const sent = await sendMail({ to, ...email, messageKey: `tickets-${edition}-${zonedDate(now, timeZone)}${readable ? "" : "-unread"}` });
  if (!sent.ok) {
    console.error("[tickets] send failed:", sent.reason);
    return reply(502, { ok: false, error: "Send failed." });
  }
  if (!readable) console.error(`[tickets] tickets not readable: ${state}`);
  return reply(readable ? 200 : 502, { ok: readable, edition });
}
