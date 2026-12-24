import { NextResponse } from "next/server";
import { z } from "zod";
import { openValue, removeConnection, saveConnection } from "@/lib/connections/entries";
import { saveInput } from "@/lib/connections/schema";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSessionWithAge } from "@/lib/dashboard/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), connection: z.uuid(), secret: z.uuid(), how: z.enum(["view", "copy"]) }),
  z.object({ action: z.literal("save"), connection: saveInput }),
  z.object({ action: z.literal("remove"), id: z.uuid(), version: z.number().int() }),
]);
const fail = (status: number, error: string, extra: object = {}) => NextResponse.json({ ok: false, error, ...extra }, { status, headers: noStore });

/**
 * Admin only, and only soon after signing in: show one stored value, or change a connection.
 * Every call is recorded by the database (who, what, when), never with the value.
 */
export async function POST(req: Request) {
  const session = await getSessionWithAge();
  if (!session) return fail(401, "Not signed in.");
  if (!sameOrigin(req)) return fail(403, "Refused.");
  if (!session.fresh) return fail(403, "Sign in again to work with passwords and keys.", { signIn: true });
  if (limited(`connection-entries:${session.email}:${clientIp(req)}`, 200, 60 * 60_000)) return fail(429, "Too many requests. Try again later.");

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues.find((i) => i.path.at(-1) === "link")?.message ?? "Something in the form isn't valid.");
  const d = parsed.data;
  const r =
    d.action === "open" ? await openValue(d.connection, d.secret, d.how, session.email)
    : d.action === "save" ? await saveConnection(d.connection, session.email)
    : await removeConnection(d.id, d.version, session.email);
  return r.ok ? NextResponse.json(d.action === "open" ? r : { ok: true }, { headers: noStore }) : fail(r.status, r.error);
}
