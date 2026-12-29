import { backToLogin, readCookie, redirectNoStore, setCookie } from "@/lib/dashboard/auth-responses";
import { cookieNames, dashboardConfig } from "@/lib/dashboard/config";
import { flowValues } from "@/lib/dashboard/google";
import { clientIp, limited } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { channelId, finish, finishDrive, KEEP_S, openKept, sealKept, withChannel, withClient, withDrive, type Problem } from "@/lib/marketing/youtube/connect";
import { describe, download } from "@/lib/marketing/youtube/drive";
import { addPicked, each, readQueue, saveLink } from "@/lib/marketing/youtube/queue";
import { serverNet } from "@/lib/marketing/youtube/run";
import { Refused } from "@/lib/marketing/youtube/upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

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
  const go = readCookie(req, names.youtubeGo);
  const picking = go?.startsWith("drive.") ? channelId.safeParse(go.split(".")[1]).data : undefined;
  const random = picking ? go!.split(".")[2] : go;
  if (!random || params.get("state") !== flowValues(random).state) return problem("google");
  const code = params.get("code");
  if (picking) {
    const drive = (query: string) => {
      const res = back(`channel=${picking}&from=drive&${query}`);
      setCookie(res, names.youtubeGo, "", 0);
      return res;
    };
    if (!code) return drive("problem=nofiles");
    try {
      const { link } = await readQueue();
      const client = link.clients.find((c) => c.id === link.channels.find((x) => x.id === picking)?.client);
      if (!client) return drive("problem=client");
      const r = await finishDrive(client, code, random, link.drives ?? []);
      if (!r.ok) return drive(`problem=${r.problem}`);
      await saveLink((k) => withDrive(k, r.drive), session.email);
      const ids = [...new Set((params.get("picked_file_ids") ?? "").split(","))].filter((x) => /^[\w-]{10,120}$/.test(x)).slice(0, 300);
      if (!ids.length) return drive("problem=nofiles");
      const d = { net: serverNet, token: async () => r.token };
      const files = await each(ids, (id) => describe(d, id).catch((e: unknown) => { if (e instanceof Refused) return null; throw e; }));
      const n = await addPicked(picking, r.drive.id, files.filter((f) => f !== null), async (id) => (await download(d, id)).text(), session.email);
      return drive(`added=${n.added}&again=${n.again}&other=${n.other + files.filter((f) => f === null).length}`);
    } catch (e) {
      console.error("[youtube] the picked files weren't added:", e instanceof Error ? e.message : e);
      return drive(e instanceof Error && /isn't switched on/.test(e.message) ? "problem=drive" : "problem=saved");
    }
  }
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
