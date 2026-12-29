import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { runUploads } from "@/lib/marketing/youtube/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const same = (a: string, b: string) => Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/** Every two hours (vercel.json, `schedules`), with `Authorization: Bearer $CRON_SECRET`: goes on with the founder's uploads from Google Drive. Ends at once when there are none. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !process.env.PROGRESS_WRITE_KEY) return reply(503, { ok: false, error: "Not configured." });
  if (!same((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), secret)) return reply(401, { ok: false });
  try {
    const { state, sent } = await runUploads();
    return reply(200, { ok: true, state, sent });
  } catch (e) {
    console.error("[uploads] not run:", e instanceof Error ? e.message : e);
    return reply(502, { ok: false });
  }
}
