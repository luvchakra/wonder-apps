import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dashboardConfig } from "@/lib/dashboard/config";
import { sendMail } from "@/lib/dashboard/mail";
import { noStore } from "@/lib/dashboard/request-guards";
import { morningEmail } from "@/lib/plans/morning-email";
import { readPlans } from "@/lib/plans/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Vercel Schedules calls this every morning at 08:00 India time (vercel.json, `schedules`) with
 * `Authorization: Bearer $CRON_SECRET`. It emails the top tickets to TICKETS_EMAIL_TO only.
 * Ticket contents and the address are never logged or returned.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    console.error("[tickets-email] CRON_SECRET is missing or too short; refusing to run.");
    return NextResponse.json({ ok: false, error: "Not configured." }, { status: 503, headers: noStore });
  }
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!same(given, secret)) return NextResponse.json({ ok: false }, { status: 401, headers: noStore });

  const to = dashboardConfig.ticketsEmailTo();
  if (!to.length) {
    console.error("[tickets-email] TICKETS_EMAIL_TO is not set.");
    return NextResponse.json({ ok: false, error: "No recipient configured." }, { status: 503, headers: noStore });
  }

  const { state, plans, unreadable } = await readPlans();
  const origin = dashboardConfig.origin();
  const now = new Date();
  const timeZone = dashboardConfig.timeZone();
  const read = state === "ok";
  const names = new Map(plans.businesses.map((b) => [b.id, b.name]));
  // A morning without the list is said, not skipped: a missing email looks like a quiet day.
  const mail = read
    ? morningEmail(plans.issues, { nameOf: (app) => names.get(app) ?? app, origin, now, timeZone, unreadable })
    : { subject: "Today's tickets couldn't be read", text: `The ticket list couldn't be read this morning.\n\n${origin}/dashboard/tickets`, html: `<p>The ticket list couldn't be read this morning.</p><p><a href="${origin}/dashboard/tickets">Open the tickets</a></p>` };

  // One message id a day, so a repeated run shows as the same email.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  const sent = await sendMail({ to, ...mail, messageKey: `tickets-${day}${read ? "" : "-unread"}` });
  if (!sent.ok) console.error("[tickets-email] send failed:", sent.reason);
  else console.log(`[tickets-email] sent (tickets ${state})`);
  return NextResponse.json({ ok: read && sent.ok, sent: sent.ok, tickets: state }, { status: read && sent.ok ? 200 : 502, headers: noStore });
}
