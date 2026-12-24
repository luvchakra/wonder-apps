import { NextResponse } from "next/server";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { change } from "@/lib/pitch/schema";
import { savePitch } from "@/lib/pitch/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: noStore });

/** Admin only: fill in an answer, mark a deck ready, or tick a data-room document. Nothing here sends anything to anyone. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, "Not signed in.");
  if (!sameOrigin(req)) return fail(403, "Refused.");
  if (limited(`pitch:${session.email}:${clientIp(req)}`, 300, 60 * 60_000)) return fail(429, "Too many changes. Try again later.");
  const raw = await req.text();
  if (raw.length > 20_000) return fail(413, "That's too long.");
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return fail(400, "Malformed request.");
  }
  const parsed = change.safeParse(input);
  if (!parsed.success) return fail(400, "That change isn't valid.");
  const r = await savePitch(parsed.data, session.email);
  return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(r.status, r.error);
}
