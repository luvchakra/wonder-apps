import { NextResponse } from "next/server";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { change } from "@/lib/finances/schema";
import { apply, readHistory } from "@/lib/finances/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Admin only: every change to every entry, for the accountant's file. */
export async function GET() {
  if (!(await getSession())) return reply({ ok: false, error: "Not signed in." }, 401);
  const history = await readHistory(null);
  return history ? reply({ ok: true, ...history }) : reply({ ok: false, error: "The changes couldn't be read. Try again." }, 502);
}

/** Admin only: adds or changes an entry, adds or hides a bill, closes a period. Moves no money. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  if (limited(`finances:${session.email}:${clientIp(req)}`, 600, 60 * 60_000)) return reply({ ok: false, error: "Too many changes. Try again later." }, 429);
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: parsed.error.issues.at(0)?.message ?? "That isn't valid." }, 400);
  const r = await apply(parsed.data, session.email);
  return reply(r.ok ? r : { ok: false, error: r.error }, r.ok ? 200 : r.status);
}
