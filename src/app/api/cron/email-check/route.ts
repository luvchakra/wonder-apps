import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { contactEmail } from "@/lib/contact-email";
import { alertOnProblems, alertOnProgress } from "@/lib/dashboard/alerts";
import { dashboardConfig } from "@/lib/dashboard/config";
import { sendMail } from "@/lib/dashboard/mail";
import { deliver } from "@/lib/dashboard/newsletter-run";
import { clientIp, limited, noStore } from "@/lib/dashboard/request-guards";
import { signInEmail } from "@/lib/dashboard/sign-in-email";
import { newAccountsEmail, toolUseEmail } from "@/lib/notices/email";
import { readPlans } from "@/lib/plans/store";
import { ticketToken } from "@/lib/plans/ticket-answer";
import { buildTicketEmail, ticketsUnreadEmail } from "@/lib/plans/ticket-email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/**
 * Sends one "[Test]" copy of every email this site sends to EMAIL_CHECK_TO, to see how each arrives.
 * The address comes only from the settings, never from the request, and the usual recipients get
 * nothing. `?only=contact,signIn` sends just those. Off unless EMAIL_CHECK_KEY and EMAIL_CHECK_TO are both set.
 */
export async function POST(req: Request) {
  const key = process.env.EMAIL_CHECK_KEY ?? "";
  const address = (process.env.EMAIL_CHECK_TO ?? "").trim();
  if (key.length < 32 || !address.includes("@")) return reply(503, { ok: false, error: "Not configured." });
  if (!same((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), key)) return reply(401, { ok: false });
  if (limited(`email-check:${clientIp(req)}`, 5, 60 * 60_000)) return reply(429, { ok: false });

  const to = [address];
  const origin = dashboardConfig.origin();
  const now = new Date();
  const timeZone = dashboardConfig.timeZone();
  const send = async (m: { subject: string; html: string; text: string; amp?: string }) => (await sendMail({ to, ...m, subject: `[Test] ${m.subject}` })).ok;
  const { state, plans, unreadable } = await readPlans();
  const tickets = (edition: "morning" | "evening") => () =>
    state === "ok" ? send(buildTicketEmail(plans, { edition, now, timeZone, origin, unreadable, token: (t) => ticketToken(t, address) })) : Promise.resolve(false);
  const sample = { name: "Test Sender", email: address, organisation: "Test & Sons", role: "partner", message: "This is a test of the contact form.\nIt has a second line." };

  const emails: Record<string, () => Promise<boolean>> = {
    signIn: () => send(signInEmail(`${origin}/dashboard/login`)),
    contact: () => send(contactEmail(sample, ["WonderArk", "WonderID"])),
    ticketsMorning: tickets("morning"),
    ticketsEvening: tickets("evening"),
    ticketsUnread: () => send(ticketsUnreadEmail(origin, now, timeZone)),
    newsletterWeekly: async () => (await deliver("weekly", to, { test: true })).result.ok,
    newsletterMonthly: async () => (await deliver("monthly", to, { test: true })).result.ok,
    newAccount: () => send(newAccountsEmail("Sample app", { added: [{ what: "YouTube", n: 1 }], now, timeZone, origin })),
    toolUse: () => send(toolUseEmail({ news: [{ day: "", tool: "Sample tool", uses: 1, saved: 1, failed: 0, groups: [{ device: "Phone", source: "Google", opened: 1, saved: 1, failed: 0 }], after: ["Another tool"], apps: ["WonderWorks"], today: 3, week: 9, weekSaved: 4 }], since: new Date(now.getTime() - 20 * 60_000), now, timeZone, origin })),
    collectionAlert: () => alertOnProblems({ ok: false, stored: 0, ms: 0, periods: {}, products: [{ slug: "sample", status: "unreachable", note: "this is only a test" }] }, { sample: "Sample product" }, to),
    progressAlert: () => alertOnProgress([{ slug: "sample", ok: false, error: "this is only a test" }], { sample: "Sample product" }, to),
  };
  const only = new URL(req.url).searchParams.get("only")?.split(",");
  // One at a time, because the mailbox may refuse many connections at once. Stop before the platform would.
  const sent: Record<string, boolean | "no time left"> = {};
  const started = Date.now();
  for (const [name, go] of Object.entries(emails)) {
    if (only && !only.includes(name)) continue;
    if (Date.now() - started > 35_000) {
      sent[name] = "no time left";
      continue;
    }
    sent[name] = await go().catch((e: unknown) => {
      console.error(`[email-check] ${name}:`, e instanceof Error ? e.message : e);
      return false;
    });
  }
  const ok = Object.values(sent).every((v) => v === true);
  return reply(ok ? 200 : 502, { ok, sent });
}
