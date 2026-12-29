import { NextResponse } from "next/server";
import { readCookie, setCookie } from "@/lib/dashboard/auth-responses";
import { cookieNames } from "@/lib/dashboard/config";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { newNonce } from "@/lib/dashboard/tokens";
import { readMarketing } from "@/lib/marketing/store";
import { accessToken, ask, authorizeUrl, canKeep, GO_S, heldChannel, KEEP_S, openKept, revoke, sealKept, together, withChannel, withClient, withoutChannel } from "@/lib/marketing/youtube/connect";
import { readQueue, saveLink } from "@/lib/marketing/youtube/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Admin only: connects this browser to a YouTube channel, and gives the upload page a short-lived token while the marketing rules allow it. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  if (limited(`youtube:${session.email}:${clientIp(req)}`, 300, 60 * 60_000)) return reply({ ok: false, error: "Too many tries. Try again in an hour." }, 429);
  const parsed = ask.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: parsed.error.issues.at(0)?.message ?? "That isn't valid." }, 400);
  if (!canKeep()) return reply({ ok: false, error: "A connection can't be kept safely on this deployment." }, 503);
  const c = parsed.data;
  const names = cookieNames();
  const kept = openKept(readCookie(req, names.youtube), session.email);

  if (c.action === "token") {
    const held = heldChannel(await readMarketing(), c.channel);
    if (held) return reply({ ok: false, error: held }, 423);
    // A channel that only the server holds works in every browser the founder is signed in to here.
    const t = await accessToken(kept.channels.some((x) => x.id === c.channel) ? kept : ((await readQueue().catch(() => null))?.link ?? kept), c.channel);
    return t.ok ? reply({ ok: true, token: t.token, seconds: t.seconds }) : reply({ ok: false, error: t.error }, t.status);
  }
  if (c.action === "disconnect") {
    const link = (await readQueue().catch(() => null))?.link;
    // The server's copy goes first: if that can't be saved, nothing is said to be disconnected.
    if (!link) return reply({ ok: false, error: "The database didn't answer, so nothing was disconnected. Try again." }, 502);
    if (link.channels.some((x) => x.id === c.channel)) await saveLink((k) => withoutChannel(k, c.channel), session.email);
    const forgotten = await revoke(together(kept, link), c.channel);
    const res = reply({ ok: true, note: forgotten ? "Disconnected." : "Disconnected here. Google didn't answer, so also remove the permission in your Google account." });
    setCookie(res, names.youtube, sealKept(withoutChannel(kept, c.channel), session.email), KEEP_S);
    return res;
  }
  if (c.action === "pick") {
    // From here on the server uploads by itself, so it needs its own copy of the channel's connection.
    const channel = kept.channels.find((x) => x.id === c.channel);
    const client = kept.clients.find((x) => x.id === channel?.client);
    try {
      if (channel && client) await saveLink((k) => withChannel(withClient(k, client), channel), session.email);
      const { link } = await readQueue();
      const id = link.channels.find((x) => x.id === c.channel)?.client;
      if (!id) return reply({ ok: false, error: "This channel isn't connected. Connect it again." }, 409);
      const random = newNonce();
      const res = reply({ ok: true, url: authorizeUrl(id, random, true) });
      setCookie(res, names.youtubeGo, `drive.${c.channel}.${random}`, GO_S);
      return res;
    } catch {
      console.error("[youtube] the server's connection wasn't saved");
      return reply({ ok: false, error: "The database didn't save that. Try again." }, 502);
    }
  }
  const next = c.client ? withClient(kept, c.client) : kept;
  if (!next.clients.length) return reply({ ok: false, error: "Paste the client ID and client secret first." }, 400);
  const random = newNonce();
  const res = reply({ ok: true, url: authorizeUrl(next.clients[0].id, random) });
  setCookie(res, names.youtubeGo, random, GO_S);
  setCookie(res, names.youtube, sealKept(next, session.email), KEEP_S);
  return res;
}
