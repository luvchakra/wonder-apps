import "server-only";
import { sendMail } from "@/lib/dashboard/mail";
import { dashboardConfig } from "@/lib/dashboard/config";
import { subjectStamp } from "@/lib/dashboard/window";
import { countSent, routesFor } from "@/lib/emails/store";
import { accessToken, heldChannel, type Kept } from "./connect";
import { describe, download, fromDrive } from "./drive";
import { allowanceBack, CUTOFF_MS, failed, findOn, missing, owed, rowInstant, type OnChannel, type Row } from "./list";
import { claimed, each, readQueue, saveItem, saveRun, working, type Item, type Queue, type Run } from "./queue";
import { Halt, onChannel, playlists, Refused, sendExtras, sendVideo, Stopped, wrongSchedule, type Deps, type Net } from "./upload";

/**
 * Uploads what is on the server's list, soonest first, with nobody's computer on: at once when the founder starts it, and
 * then every two hours (/api/cron/uploads) until the list is empty. One run at a time; each stops before the platform would cut
 * it off, and the next goes on from the byte YouTube has. Rules decide everything; no AI is involved.
 */
const BY = "Automatic upload";
/** The platform ends a run after 300 seconds. */
const WORK_MS = 225_000;
const LEASE_MS = 330_000;
/** A channel's own daily limit has no known end, so it is tried again now and then. */
const LIMIT_MS = 3 * 3_600_000;
/** After this many runs without an answer the founder is told. */
const AWAY = 3;

export const serverNet: Net = async (c) => {
  try {
    const signal = AbortSignal.any([AbortSignal.timeout(55_000), ...(c.signal ? [c.signal] : [])]);
    // "Resume" (308) is an answer here, not a redirect.
    const res = await fetch(c.url, { method: c.method, headers: c.headers, body: c.body, redirect: "manual", cache: "no-store", signal });
    const blob = c.bytes && res.ok ? await res.blob() : undefined;
    return { status: res.status, text: blob && !/json|text/.test(blob.type) ? "" : blob ? await blob.text() : await res.text(), header: (n) => res.headers.get(n), blob };
  } catch {
    return { status: 0, text: "", header: () => null };
  }
};

/** Tokens for one run, asked once each. */
function access(k: () => Kept, net: Net, now: () => number) {
  const have = new Map<string, { value: string; until: number }>();
  return (id: string, drive = false) => ({
    net,
    token: async (fresh?: boolean) => {
      const key = `${drive}:${id}`;
      const old = have.get(key);
      if (!fresh && old && old.until > now()) return old.value;
      const t = await accessToken(k(), id, drive);
      if (!t.ok) throw new Halt(t.error, t.status === 409 ? "connect" : "away");
      have.set(key, { value: t.token, until: now() + (t.seconds - 300) * 1000 });
      return t.token;
    },
  });
}

export type Ran = { state: "nothing" | "busy" | "ran"; sent: number; news: string[] };
type Opts = { net?: Net; now?: () => number; wait?: Deps["wait"]; signal?: AbortSignal; tell?: (news: string[]) => Promise<void> };
const pause: Deps["wait"] = (ms, signal) => new Promise((done) => { const t = setTimeout(done, ms); signal?.addEventListener("abort", () => { clearTimeout(t); done(); }, { once: true }); });

export async function runUploads({ net = serverNet, now = Date.now, wait = pause, signal = AbortSignal.timeout(WORK_MS), tell = email }: Opts = {}): Promise<Ran> {
  let q = await readQueue();
  const news: string[] = [];
  let sent = 0;
  if (!q.items.some((i) => i.go)) return { state: "nothing", sent, news };
  // Whoever writes this first has the run; for the other the record has moved on.
  if (!(await saveRun((x) => (working(x.run, now()) ? null : { until: now() + LEASE_MS })))) return { state: "busy", sent, news };

  const hold: Run["hold"] = {}, problem: Run["problem"] = {}, away: Run["away"] = {};
  const name = (r: Row) => `"${r.title.trim() || r.file.name}"`;
  const again = async () => (q = await readQueue());
  /** Writes down what has happened already. Someone else's change in between doesn't undo it. */
  async function note(id: string, patch: Parameters<typeof saveItem>[1]) {
    for (let n = 0; n < 5; n++) {
      const i = (await again()).items.find((x) => x.id === id);
      if (!i) return;
      if (await saveItem(i, patch, BY)) return;
    }
    throw new Halt("The list couldn't be saved.");
  }
  async function refuse(i: Item, why: string) {
    await note(i.id, { go: false, problem: why.slice(0, 400) });
    news.push(`${name(i)}: ${why}`);
  }

  try {
    const token = access(() => q.link, net, now);
    // Said at once, also while a channel waits for its limit: its founder may still choose another time.
    await each(q.items.filter((i) => i.go && !i.videoId), async (i) => {
      const at = rowInstant(i);
      const why = i.upload ? (at !== null && now() > at - CUTOFF_MS ? ["Its time came before the upload was finished"] : []) : missing(i, now());
      if (why.length) await refuse(i, `${why.join(". ")}. It isn't on YouTube. Choose a later time and start it again.`);
    }, 1);

    for (const channel of new Set((await again()).items.filter((i) => i.go).map((i) => i.channel))) {
      if (signal.aborted) break;
      if ((q.run.hold[channel] ?? 0) > now() || heldChannel(q.m, channel)) continue;
      const d: Deps = { ...token(channel), now, wait };
      let there: OnChannel[] | null = null;
      let lists: { id: string; title: string }[] | null = null;
      try {
        const order = q.items.filter((i) => i.go && i.channel === channel).sort((a, b) => (rowInstant(a) ?? Infinity) - (rowInstant(b) ?? Infinity)).map((i) => i.id);
        for (const id of order) {
          if (signal.aborted) throw new Stopped();
          // Read again before each video: it may have been taken back, or marketing paused.
          let i = (await again()).items.find((x) => x.id === id);
          if (!i?.go) continue;
          if (heldChannel(q.m, channel)) break;
          try {
            await d.token();
            const drive = token(i.drive.account, true);
            if (!i.videoId) {
              const { size, check } = await describe(drive, i.drive.id);
              if (size !== i.file.size || check !== i.drive.check) throw new Refused("The file in Google Drive was changed since you chose it. Choose it again.");
              if (!i.upload && claimed(q, i, now())) throw new Refused("This file was begun from your PC. Finish it there, or remove it from that list.");
              const look = async (fresh: boolean) => {
                if (fresh || !there) there = await onChannel(d, channel);
                const found = findOn(i!, there.filter((v) => !q.items.some((x) => x.videoId === v.id)));
                if (found?.same === "file") throw new Refused("This file is already on the channel.");
                if (found && !i!.again) throw new Refused("A video with this title is already on the channel. If this is another video, tick that and start it again.");
              };
              // A begun upload is asked for first: it may have arrived already.
              if (!i.upload) await look(false);
              const v = await sendVideo(d, i, fromDrive(drive, { id: i.drive.id, size, type: i.drive.type }), {
                // Before any byte: only if the video is still as it was read, and not taken back.
                save: async (upload) => {
                  const version = await saveItem(i!, { upload }, BY);
                  if (!version) throw new Refused("changed");
                  i = { ...i!, upload, version };
                },
                recheck: () => look(true),
                progress: () => {},
              }, signal);
              const wrong = wrongSchedule(i, v);
              await note(id, { videoId: v.id, upload: undefined, problem: wrong });
              sent++;
              if (wrong) news.push(`${name(i)}: ${wrong}`);
              i = { ...i, videoId: v.id, problem: wrong ?? undefined };
            }
            if (owed(i)) {
              const file = async (x: Row["picture"]) => (x?.drive ? { ...x, blob: await download(drive, x.drive, signal) } : undefined);
              if (i.playlist && !lists) lists = await playlists(d);
              const wants = (k: "picture" | "subtitles") => !!i![k] && i!.sent?.[k] !== true;
              const full = { ...i, videoId: i.videoId!, picture: wants("picture") ? await file(i.picture) : undefined, subtitles: wants("subtitles") ? { ...(await file(i.subtitles))!, lang: i.subtitles!.lang } : undefined };
              await sendExtras(d, full, lists ?? [], async (s) => { i = { ...i!, sent: { ...i!.sent, ...s } }; await note(id, { sent: i.sent }); }, signal);
              const lost = failed(i);
              if (lost.length) news.push(`${name(i)} is on YouTube, but something is missing: ${lost.join("; ")}.`);
            }
            await note(id, { go: false });
          } catch (e) {
            if (!(e instanceof Refused)) throw e;
            // Taken back or edited at that very moment: nothing was sent, and the founder's change stands.
            if (e.message !== "changed") await refuse(i, e.message);
          }
        }
        away[channel] = 0;
        problem[channel] = "";
      } catch (e) {
        if (e instanceof Stopped || signal.aborted) break;
        const why = e instanceof Halt ? e.why : "away";
        if (!(e instanceof Halt)) console.error("[uploads] stopped:", e instanceof Error ? e.message : e);
        if (why === "limit") hold[channel] = now() + LIMIT_MS;
        if (why === "day") hold[channel] = allowanceBack(now()) + 5 * 60_000;
        away[channel] = why === "away" ? (q.run.away[channel] ?? 0) + 1 : 0;
        problem[channel] = { limit: "The channel's daily limit is reached. The rest goes up by itself when YouTube opens it again.", day: "Today's free YouTube allowance is used up. The rest goes up by itself tomorrow.", connect: e instanceof Error ? e.message : "", away: "YouTube or Google Drive didn't answer. It is tried again every two hours." }[why];
        const title = q.link.channels.find((c) => c.id === channel)?.title ?? "A channel";
        if (why === "connect" && problem[channel] !== q.run.problem[channel]) news.push(`${title}: ${problem[channel]} Nothing goes up until then.`);
        if (away[channel] === AWAY) news.push(`${title}: YouTube or Google Drive hasn't answered for ${AWAY * 2} hours.`);
      }
    }
  } finally {
    await saveRun((x) => ({ until: 0, at: now(), hold: { ...x.run.hold, ...hold }, problem: { ...x.run.problem, ...problem }, away: { ...x.run.away, ...away } })).catch(() => console.error("[uploads] the end of the run wasn't saved; the next one starts when its time is over"));
    if (news.length) await tell(news).catch(() => console.error("[uploads] the email wasn't sent"));
  }
  return { state: "ran", sent, news };
}

/** Only when something needs the founder. The page says the same. */
async function email(news: string[]) {
  const { to } = (await routesFor("uploads")).uploads;
  if (!to.length) return;
  const page = `${dashboardConfig.origin()}/dashboard/marketing/upload`;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
  const sent = await sendMail({
    to,
    subject: `YouTube uploads: ${news.length === 1 ? "1 thing needs" : `${news.length} things need`} you, ${subjectStamp(new Date(), dashboardConfig.timeZone())}`,
    text: `YouTube uploads need you:\n\n${news.map((n) => `- ${n}`).join("\n")}\n\nOpen ${page}`,
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px 24px;color:#111">
<h1 style="font-size:20px;margin:0 0 12px">YouTube uploads need you</h1>
<ul style="font-size:15px;line-height:1.5;color:#333;padding-left:18px">${news.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
<p style="font-size:14px;color:#555"><a href="${esc(page)}">Open the upload page</a></p>
</div>`,
    messageKey: `uploads-${Date.now()}`,
  });
  if (sent.ok) await countSent("uploads");
  else console.error("[uploads] the email wasn't sent:", sent.reason);
}

/** What the page shows of the server's work on one channel. Never a key, an address or a file's place in Drive. */
export function shown(q: Queue, channel: string, now: number) {
  return {
    rows: q.items.filter((i) => i.channel === channel).map(({ id, version, upload, picture, subtitles, drive: _d, ...r }) => { void _d; return { ...r, id, version, ...(upload ? { upload: { url: "", at: upload.at } } : {}), ...(picture ? { picture: { name: picture.name } } : {}), ...(subtitles ? { subtitles: { name: subtitles.name, lang: subtitles.lang } } : {}) }; }),
    busy: working(q.run, now),
    problem: q.run.problem[channel] ?? "",
    /** When the channel is tried again after a limit. */
    until: (q.run.hold[channel] ?? 0) > now ? q.run.hold[channel] : null,
  };
}
export type Shown = ReturnType<typeof shown>;
