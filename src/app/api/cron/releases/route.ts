import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { watchAll } from "@/lib/releases/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const same = (a: string, b: string) => Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * The releases' own clock (vercel.json, `schedules`, every 20 minutes), with `Authorization: Bearer
 * $CRON_SECRET`. Finds releases, approvals and checks that wait for a signal that never came, and carries on
 * without it. See docs/releases.md, "Signals that don't come".
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ ok: false, error: "Not configured." }, { status: 503, headers: noStore });
  if (!same((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), secret)) return NextResponse.json({ ok: false }, { status: 401, headers: noStore });
  const { ok } = await watchAll();
  if (!ok) console.error("[releases] the look-over didn't finish");
  return NextResponse.json({ ok }, { status: ok ? 200 : 502, headers: noStore });
}
