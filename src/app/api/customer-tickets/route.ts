import { NextResponse } from "next/server";
import { clientIp, limited, noStore } from "@/lib/dashboard/request-guards";
import { addCustomerTicket, appOfKey, customerCall, forgetMessage, ownLink } from "@/lib/plans/customer";
import { ticketNumber } from "@/lib/plans/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (status: number, body: object, headers: Record<string, string> = {}) => NextResponse.json(body, { status, headers: { ...noStore, ...headers } });

/**
 * Our other apps hand over the feedback and complaints they receive; each becomes a ticket
 * (docs/dashboard/README.md, Customer tickets). An app proves itself with the key it already has for the Emails
 * page and reaches only its own messages. The same `ref` always gives the same ticket.
 */
export async function POST(req: Request) {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (key.length < 32 || key.length > 200) return reply(401, { ok: false });
  const raw = await req.text();
  if (raw.length > 60_000) return reply(413, { ok: false, error: "Too large." });
  try {
    const app = await appOfKey(key);
    if (!app) return limited(`customer-tickets:${clientIp(req)}`, 20, 10 * 60_000) ? reply(429, { ok: false }, { "Retry-After": "600" }) : reply(401, { ok: false });
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return reply(400, { ok: false, error: "Malformed request." });
    }
    const parsed = customerCall.safeParse(input);
    if (!parsed.success) return reply(400, { ok: false, error: "Send {\"ref\", \"kind\", \"text\", \"at\", \"link\"?} and nothing else, or {\"forget\": ref}, or {\"ping\": true}." });
    const c = parsed.data;
    if ("ping" in c) return reply(200, { ok: true, app });
    if ("forget" in c) return reply(200, { ok: true, found: await forgetMessage(app, c.forget) });
    if (c.link && !ownLink(app, c.link)) return reply(400, { ok: false, error: "The link must be a page on the app's own live address." });
    const r = await addCustomerTicket(app, c);
    if ("limited" in r) return reply(429, { ok: false, error: "Too many messages. Try again later." }, { "Retry-After": "1800" });
    return reply(200, { ok: true, ticket: ticketNumber(r.ticket), created: r.created });
  } catch {
    console.error("[customer] the database didn't answer an app");
    return reply(502, { ok: false });
  }
}
