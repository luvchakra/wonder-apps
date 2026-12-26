import { NextResponse } from "next/server";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { change } from "@/lib/marketing/schema";
import { apply, collectMarketing } from "@/lib/marketing/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const HOUR = 60 * 60_000;

/** Admin only: marketing rules, channels, activities and read-only keys. Posts nothing anywhere, and never answers with a key. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  const who = `${session.email}:${clientIp(req)}`;
  if (limited(`marketing:${who}`, 400, HOUR)) return reply({ ok: false, error: "Too many changes. Try again later." }, 429);

  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: parsed.error.issues.at(0)?.message ?? "That isn't valid." }, 400);
  const c = parsed.data;
  if (c.action === "collect") {
    if (limited(`marketing-collect:${who}`, 12, HOUR)) return reply({ ok: false, error: "That's a lot of readings. Try again in a few minutes." }, 429);
    const r = await collectMarketing();
    return reply(r.ok ? { ok: true, note: r.read ? `Read ${r.read} ${r.read === 1 ? "channel" : "channels"}.` : "No channel can be read yet." } : { ok: false, error: r.problems.join(" ") }, r.ok ? 200 : 502);
  }
  if (c.action === "key" && limited(`marketing-key:${who}`, 20, HOUR)) return reply({ ok: false, error: "Too many tries. Try again in an hour." }, 429);
  const r = await apply(c, session.email);
  return reply(r.ok ? r : { ok: false, error: r.error }, r.ok ? 200 : r.status);
}
