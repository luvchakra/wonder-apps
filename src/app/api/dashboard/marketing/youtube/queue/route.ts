import { after, NextResponse } from "next/server";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { channelId } from "@/lib/marketing/youtube/connect";
import { apply, order, readQueue } from "@/lib/marketing/youtube/queue";
import { runUploads, shown } from "@/lib/marketing/youtube/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The first run starts as soon as the founder presses Upload, after the answer has gone out. */
export const maxDuration = 300;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const failed = () => reply({ ok: false, error: "The database didn't answer. Try again." }, 502);

/** Admin only: the server's list for one channel. */
export async function GET(req: Request) {
  if (!(await getSession())) return reply({ ok: false, error: "Not signed in." }, 401);
  const channel = channelId.safeParse(new URL(req.url).searchParams.get("channel"));
  if (!channel.success) return reply({ ok: false, error: "That isn't valid." }, 400);
  try {
    return reply({ ok: true, ...shown(await readQueue(), channel.data, Date.now()) });
  } catch {
    console.error("[uploads] the list couldn't be read");
    return failed();
  }
}

/** Admin only: changes the list, starts it, and settles which files the founder's own browser may send. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  if (limited(`uploads:${session.email}:${clientIp(req)}`, 1500, 60 * 60_000)) return reply({ ok: false, error: "Too many changes. Try again in an hour." }, 429);
  const o = order.safeParse(await req.json().catch(() => null));
  if (!o.success) return reply({ ok: false, error: "That isn't valid." }, 400);
  try {
    const r = await apply(o.data, session.email);
    if (o.data.action === "start") after(() => runUploads().catch((e) => console.error("[uploads] not run:", e instanceof Error ? e.message : e)));
    return r.ok ? reply(r) : reply({ ok: false, error: r.error }, r.status);
  } catch (e) {
    console.error(`[uploads] ${o.data.action} failed:`, e instanceof Error ? e.message : e);
    return failed();
  }
}
