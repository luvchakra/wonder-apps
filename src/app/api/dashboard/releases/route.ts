import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSessionWithAge } from "@/lib/dashboard/session";
import { connect } from "@/lib/releases/hosting";
import { APPS, type AppId } from "@/lib/releases/model";
import { answer, rollBack } from "@/lib/releases/service";
import { saveSettings } from "@/lib/releases/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** A rollback to an older version builds it again after the answer is sent. */
export const maxDuration = 300;

const id = z.number().int().min(1);
const app = z.enum(Object.keys(APPS) as [AppId, ...AppId[]]);
const note = z.string().trim().max(2000).default("");
const body = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("answer"), id, answer: z.enum(["approved", "rejected"]), note }),
  z.strictObject({ action: z.literal("rollback"), app, to: id, note }),
  z.strictObject({ action: z.literal("settings"), app, tests: z.boolean(), holds: z.boolean(), live: z.boolean() }),
  z.strictObject({ action: z.literal("key"), app, key: z.string().max(400) }),
]);
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status, headers: noStore });

/** Admin only: answer a change that waits, put an earlier version back, choose which tests run around an app's releases, or save its hosting key. */
export async function POST(req: Request) {
  const session = await getSessionWithAge();
  if (!session) return fail(401, "Not signed in.");
  if (!sameOrigin(req)) return fail(403, "Refused.");
  if (limited(`releases:${session.email}:${clientIp(req)}`, 60, 60 * 60_000)) return fail(429, "Too many changes. Try again later.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "That isn't valid.");
  const d = parsed.data;
  if (d.action === "key") {
    if (!session.fresh) return fail(403, "Saving a key needs a sign-in from the last 30 minutes. Sign out, sign in again, then paste it.");
    try {
      const r = await connect(d.app, d.key, session.email);
      return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(400, r.error);
    } catch {
      return fail(502, "The key couldn't be checked or saved. Try again.");
    }
  }
  if (d.action === "settings") {
    try {
      await saveSettings(d.app, { tests: d.tests, holds: d.holds, live: d.live }, session.email);
      return NextResponse.json({ ok: true }, { headers: noStore });
    } catch {
      return fail(502, "The database didn't save that, so nothing was changed. Try again.");
    }
  }
  const r = d.action === "answer" ? await answer(d.id, d.answer, d.note, session.email) : await rollBack(d.app, d.to, d.note, session.email);
  return r.ok ? NextResponse.json(r, { headers: noStore }) : fail(r.status, r.error);
}
