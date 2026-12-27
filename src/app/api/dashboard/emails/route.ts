import { NextResponse } from "next/server";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { change } from "@/lib/emails/kinds";
import { saveRoute } from "@/lib/emails/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Admin only: where one kind of email goes. An empty list switches it off. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  if (limited(`emails:${session.email}:${clientIp(req)}`, 200, 60 * 60_000)) return reply({ ok: false, error: "Too many changes. Try again later." }, 429);
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: parsed.error.issues.at(0)?.message ?? "That isn't valid." }, 400);
  const r = await saveRoute(parsed.data.kind, parsed.data.to, parsed.data.version, session.email);
  return reply(r.ok ? r : { ok: false, error: r.error }, r.ok ? 200 : r.status);
}
