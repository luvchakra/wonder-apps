import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { routesFor } from "@/lib/emails/store";
import { runNotices } from "@/lib/notices/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const same = (a: string, b: string) => Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/**
 * Every 20 minutes (vercel.json, `schedules`), with `Authorization: Bearer $CRON_SECRET`: emails the addresses set for them
 * about new accounts on any app and about use of the free tools. Totals only, never who. See docs/dashboard/README.md, Notices.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !process.env.PROGRESS_WRITE_KEY) return reply(503, { ok: false, error: "Not configured." });
  if (!same((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), secret)) return reply(401, { ok: false });
  const to = await routesFor("accounts", "tools");
  if (Object.values(to).some((r) => !r.to.length && !r.off)) {
    console.error("[notices] NOTICE_EMAIL_TO is not set.");
    return reply(503, { ok: false, error: "No recipient configured." });
  }
  try {
    const results = await runNotices({ accounts: to.accounts.to, tools: to.tools.to });
    const ok = !Object.values(results).includes("failed");
    return reply(ok ? 200 : 502, { ok, results });
  } catch (e) {
    console.error("[notices] not run:", e instanceof Error ? e.message : e);
    return reply(502, { ok: false });
  }
}
