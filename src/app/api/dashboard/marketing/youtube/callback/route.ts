import { backToLogin, readCookie, redirectNoStore, setCookie } from "@/lib/dashboard/auth-responses";
import { cookieNames, dashboardConfig } from "@/lib/dashboard/config";
import { flowValues } from "@/lib/dashboard/google";
import { clientIp, limited } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { finish, KEEP_S, openKept, sealKept, withChannel, withClient, type Problem } from "@/lib/marketing/youtube/connect";
import { readQueue, saveLink } from "@/lib/marketing/youtube/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const back = (query: string) => redirectNoStore(new URL(`/dashboard/marketing/upload?${query}`, dashboardConfig.origin()));

/** Google sends the browser back here after the founder allowed (or refused) access. The state must match the cookie this browser was given. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return backToLogin("google");
  const names = cookieNames();
  const problem = (p: Problem) => {
    const res = back(`problem=${p}`);
    setCookie(res, names.youtubeGo, "", 0);
    return res;
  };
  if (limited(`youtube-cb:${clientIp(req)}`, 30, 15 * 60_000)) return problem("google");
  const params = new URL(req.url).searchParams;
  const random = readCookie(req, names.youtubeGo);
  if (!random || params.get("state") !== flowValues(random).state) return problem("google");
  const code = params.get("code");
  if (!code) return problem("cancelled");
  const kept = openKept(readCookie(req, names.youtube), session.email);
  const client = kept.clients[0];
  if (!client) return problem("client");
  const r = await finish(client, code, random);
  if (!r.ok) return problem(r.problem);
  // The server's own copy, if it has one, may be the one that stopped working.
  await readQueue().then(({ link }) => (link.channels.some((c) => c.id === r.channel.id) ? saveLink((k) => withChannel(withClient(k, client), r.channel), session.email) : null)).catch(() => console.error("[youtube] the server's copy wasn't renewed"));
  const res = back(`channel=${r.channel.id}`);
  setCookie(res, names.youtubeGo, "", 0);
  setCookie(res, names.youtube, sealKept(withChannel(kept, r.channel), session.email), KEEP_S);
  return res;
}
