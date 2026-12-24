import { NextResponse } from "next/server";
import { dashboardConfig } from "@/lib/dashboard/config";
import { clientIp, limited, noStore } from "@/lib/dashboard/request-guards";
import { PROBLEM, recordAnswer } from "@/lib/plans/ticket-answer";
import { ticketNumber } from "@/lib/plans/tickets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The bare address in "Name <address>". */
const sender = () => (/<([^>]+)>/.exec(dashboardConfig.from())?.[1] ?? dashboardConfig.from()).trim().toLowerCase();

/**
 * Forms inside the email itself (AMP for Email) are sent by the mail app, which only shows the reply
 * if these headers name the email's sender. Two versions of the protocol are in use.
 */
function ampHeaders(req: Request): Record<string, string> | null {
  const v2 = req.headers.get("amp-email-sender");
  const v1 = new URL(req.url).searchParams.get("__amp_source_origin");
  if ((v2 ?? v1 ?? "").toLowerCase() !== sender()) return null;
  if (v2) return { "AMP-Email-Allow-Sender": v2 };
  return {
    "Access-Control-Allow-Origin": req.headers.get("origin") ?? "https://mail.google.com",
    "Access-Control-Expose-Headers": "AMP-Access-Control-Allow-Source-Origin",
    "AMP-Access-Control-Allow-Source-Origin": v1 as string,
  };
}

/** Records an answer from the ticket email or its page. The signed token is the authority. Never logs the token or the text. */
export async function POST(req: Request) {
  const amp = ampHeaders(req);
  const form = await req.formData().catch(() => null);
  const field = (k: string) => {
    const v = form?.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const token = field("t") ?? "";
  const r = limited(`ticket-answer:${clientIp(req)}`, 60, 10 * 60_000) ? ({ ok: false, problem: "failed" } as const) : await recordAnswer({ t: token, answer: field("answer"), note: field("note"), q: field("q") });
  if (!r.ok) console.error(`[ticket-answer] not saved: ${r.problem}`);

  if (amp) {
    const message = r.ok ? `${{ approve: "Approved", reject: "Rejected", comment: "Comment added" }[r.answer]}. Saved on ${ticketNumber(r.id)}.` : PROBLEM[r.problem];
    return NextResponse.json({ message }, { status: r.ok ? 200 : 400, headers: { ...noStore, ...amp } });
  }
  const to = new URLSearchParams({ t: token, ...(r.ok ? { done: r.answer } : { problem: r.problem }) });
  return new NextResponse(null, { status: 303, headers: { ...noStore, Location: `/ticket-answer?${to}` } });
}
