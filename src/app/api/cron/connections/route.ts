import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { refreshOutlines } from "@/lib/connections/store";
import { noStore } from "@/lib/dashboard/request-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/**
 * Upkeep of stored credential sheets, called by hand with `Authorization: Bearer
 * $CONNECTIONS_WORKER_KEY`. That key opens nothing else, and the answer is only ever two counts.
 */
export async function POST(req: Request) {
  const secret = process.env.CONNECTIONS_WORKER_KEY ?? "";
  if (secret.length < 32) return reply(503, { ok: false, error: "Not configured." });
  if (!same((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), secret)) return reply(401, { ok: false });
  const r = await refreshOutlines();
  return reply(r.failed ? 502 : 200, { ok: !r.failed, ...r });
}
