import { after, NextResponse } from "next/server";
import { readCookie } from "@/lib/dashboard/auth-responses";
import { cookieNames } from "@/lib/dashboard/config";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { channelId, openKept } from "@/lib/marketing/youtube/connect";
import { pictureType } from "@/lib/marketing/youtube/drive";
import { order, readQueue } from "@/lib/marketing/youtube/queue";
import { choices, fileFor, obey, previewFor, runSoon, shown, starts } from "@/lib/marketing/youtube/run";
import { Halt, Refused } from "@/lib/marketing/youtube/upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** What the founder asks for starts at once, after the answer has gone out. */
export const maxDuration = 300;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const failed = () => reply({ ok: false, error: "The database didn't answer. Try again." }, 502);

/** Admin only: a channel's timetable; with `choices`, the pictures and subtitles in its folder; with `file`, one of a video's own, or Drive's preview of it. */
export async function GET(req: Request) {
  if (!(await getSession())) return reply({ ok: false, error: "Not signed in." }, 401);
  const params = new URL(req.url).searchParams;
  const channel = channelId.safeParse(params.get("channel"));
  if (!channel.success) return reply({ ok: false, error: "That isn't valid." }, 400);
  try {
    const q = await readQueue();
    if (params.has("choices")) return reply({ ok: true, ...(await choices(q, channel.data)) });
    const file = params.get("file");
    if (!file) return reply({ ok: true, ...shown(q, channel.data, Date.now()) });
    if (params.get("what") === "subtitles") return reply({ ok: true, text: await (await fileFor(q, file, "subtitles"))?.text() ?? "" });
    // Only a video without a thumbnail of its own asks for this. The address changes with the video (`v`).
    const seen = params.get("what") === "preview";
    const picture = await (seen ? previewFor(q, file) : fileFor(q, file, "picture"));
    if (!picture) return reply({ ok: false }, 404);
    const bytes = new Uint8Array(await picture.arrayBuffer());
    const type = pictureType(bytes);
    // YouTube takes no WebP, so one of the video's own isn't shown as if it did.
    return type && (seen || type !== "image/webp") ? new NextResponse(bytes, { headers: { "Content-Type": type, "Cache-Control": `private, max-age=${seen ? 86_400 : 3600}`, "X-Content-Type-Options": "nosniff" } }) : reply({ ok: false }, 404);
  } catch (e) {
    if (e instanceof Halt || e instanceof Refused) return reply({ ok: false, error: e.message }, 409);
    console.error("[uploads] the list couldn't be read:", e instanceof Error ? e.message : e);
    return failed();
  }
}

/** Admin only: links the folder, changes the timetable, and settles which files the founder's own browser may send. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  if (limited(`uploads:${session.email}:${clientIp(req)}`, 1500, 60 * 60_000)) return reply({ ok: false, error: "Too many changes. Try again in an hour." }, 429);
  const o = order.safeParse(await req.json().catch(() => null));
  if (!o.success) return reply({ ok: false, error: o.error.issues.find((i) => i.code === "custom")?.message || "That isn't valid." }, 400);
  try {
    const r = await obey(o.data, session.email, openKept(readCookie(req, cookieNames().youtube), session.email));
    if (r.ok && starts(o.data)) after(() => runSoon().catch((e) => console.error("[uploads] not run:", e instanceof Error ? e.message : e)));
    return r.ok ? reply(r) : reply({ ok: false, error: r.error }, r.status);
  } catch (e) {
    console.error(`[uploads] ${o.data.action} failed:`, e instanceof Error ? e.message : e);
    return failed();
  }
}
