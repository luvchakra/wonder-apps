import "server-only";
import { sendMail } from "@/lib/dashboard/mail";
import { dashboardConfig } from "@/lib/dashboard/config";
import { subjectStamp } from "@/lib/dashboard/window";
import { countSent, routesFor } from "@/lib/emails/store";
import { accessToken, canKeep, heldChannel, readerFrom, readerToken, withChannel, withClient, type Kept } from "./connect";
import { describe, download, fromDrive, listFolder, preview, resolveFolder, type Access } from "./drive";
import { moveLive, readFolder } from "./folder";
import { allowanceBack, failed, findOn, gaps, inIndia, kindOf, missing, owed, rowInstant, type OnChannel, type Row } from "./list";
import { due, planned } from "./plan";
import { apply, claimed, edited, no, readQueue, saveFolder, saveItem, saveLink, saveRun, settle, STALE, working, type Done, type Item, type Order, type Patch, type Queue, type Run } from "./queue";
import { amendVideo, Halt, Late, onChannel, playlists, publicNow, Refused, sendExtras, sendVideo, Stopped, wrongSchedule, type Deps, type Net } from "./upload";

/**
 * Runs the timetable with nobody's computer on: every two hours (/api/cron/uploads), and at once when the founder asks. It
 * reads the linked folders, gives new videos their time, and uploads what is due within the next hours (plan.ts), private
 * until its time. One run at a time; each stops before the platform would cut it off, and the next goes on from the byte
 * YouTube has. Rules decide everything; no AI is involved.
 */
const BY = "Automatic upload";
/** The platform ends a run after 300 seconds. */
const WORK_MS = 225_000;
const LEASE_MS = 330_000;
/** A reading for a page that was opened takes some seconds. If it dies, the next run goes on after this. */
const READ_MS = 120_000;
/** A page that is opened has the folder read again when the last reading is older than this. */
const FRESH_MS = 5 * 60_000;
/** A channel's own daily limit has no known end, so it is tried again now and then. */
const LIMIT_MS = 3 * 3_600_000;
/** After this many runs without an answer the founder is told. */
const AWAY = 3;
/** A video's other files may come into the folder a little after it, so the founder isn't told at once that they are missing. */
const PATIENCE_MS = 90 * 60_000;
const LATE_PUBLIC = "Its time has come, but YouTube doesn't show it to everybody.";

/** An answer's bytes, or nothing when there are more than `most`: then the rest isn't read. */
async function atMost(res: Response, most: number): Promise<Blob | null> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const from = res.body?.getReader();
  for (let r = await from?.read(); r && !r.done; r = await from!.read()) {
    if ((size += r.value.length) > most) { await from!.cancel().catch(() => undefined); return null; }
    parts.push(new Uint8Array(r.value));
  }
  return new Blob(parts, { type: res.headers.get("content-type") ?? "" });
}
export const serverNet: Net = async (c) => {
  try {
    const signal = AbortSignal.any([AbortSignal.timeout(55_000), ...(c.signal ? [c.signal] : [])]);
    // "Resume" (308) is an answer here, not a redirect.
    const res = await fetch(c.url, { method: c.method, headers: c.headers, body: c.body, redirect: "manual", cache: "no-store", signal });
    const blob = c.bytes && res.ok ? await (c.most ? atMost(res, c.most) : res.blob()) : undefined;
    if (blob === null) return { status: 0, text: "", header: () => null };
    return { status: res.status, text: blob && !/json|text/.test(blob.type) ? "" : blob ? await blob.text() : await res.text(), header: (n) => res.headers.get(n), blob };
  } catch {
    return { status: 0, text: "", header: () => null };
  }
};

/** Tokens, asked once each. `reader` is Google Drive's. */
function access(k: () => Kept, net: Net, now: () => number) {
  const have = new Map<string, { value: string; until: number }>();
  return (id: string) => ({
    net,
    token: async (fresh?: boolean) => {
      const old = have.get(id);
      if (!fresh && old && old.until > now()) return old.value;
      const t = await (id === "reader" ? readerToken(k()) : accessToken(k(), id));
      if (!t.ok) throw new Halt(t.error, t.status === 409 ? "connect" : "away");
      have.set(id, { value: t.token, until: now() + (t.seconds - 300) * 1000 });
      return t.token;
    },
  });
}

export type Ran = { state: "nothing" | "busy" | "ran"; sent: number; news: string[] };
type Opts = { net?: Net; now?: () => number; wait?: Deps["wait"]; signal?: AbortSignal; tell?: (news: string[]) => Promise<void> };
const pause: Deps["wait"] = (ms, signal) => new Promise((done) => { const t = setTimeout(done, ms); signal?.addEventListener("abort", () => { clearTimeout(t); done(); }, { once: true }); });
const extras = (i: Item) => owed(i) && !i.skip && (!!i.retry || !failed(i).length);
const named = (r: Row) => `"${r.title.trim() || r.file.name}"`;

export async function runUploads({ net = serverNet, now = Date.now, wait = pause, signal = AbortSignal.timeout(WORK_MS), tell = email }: Opts = {}): Promise<Ran> {
  let q = await readQueue();
  const news: string[] = [];
  let sent = 0;
  if (!q.folders.length) return { state: "nothing", sent, news };
  // Whoever writes this first has the run; for the other the record has moved on.
  for (let reading = false; !(await saveRun((x) => { reading = x.run.reading; return working(x.run, now()) ? null : { until: now() + LEASE_MS, reading: false }; })); ) {
    // A page that was opened only reads, for seconds: this run waits for it rather than miss its turn.
    if (!reading || signal.aborted) return { state: "busy", sent, news };
    await wait(5_000, signal);
  }
  q = await readQueue();

  const hold: Run["hold"] = {}, problem: Run["problem"] = {}, away: Run["away"] = {};
  const again = async () => (q = await readQueue());
  /** Writes down what has happened already. Someone else's change in between doesn't undo it. */
  async function note(id: string, patch: Patch) {
    for (let n = 0; n < 5; n++) {
      const i = (await again()).items.find((x) => x.id === id);
      if (!i) return;
      if (await saveItem(i, patch, BY)) return;
    }
    throw new Halt("The list couldn't be saved.");
  }
  async function refuse(i: Item, why: string, more: Patch = {}) {
    await note(i.id, { now: null, problem: why.slice(0, 400), ...more });
    if (!more.skip) news.push(`${named(i)}: ${why}`);
  }
  /** What stopped a channel: when it is tried again, what the page says, and whether the founder has to know. */
  function stopped(channel: string, e: unknown) {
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

  try {
    const token = access(() => q.link, net, now);
    const reader = token("reader");
    for (const { channel } of q.folders) {
      if (signal.aborted) break;
      const d: Deps = { ...token(channel), now, wait };
      const f = () => q.folders.find((x) => x.channel === channel);
      /** Asks YouTube whether those whose time has come are public, and moves them to the folder Live. */
      const published = async () => {
        const time = (i: Item) => rowInstant(i) ?? Infinity;
        const ready = (await again()).items.filter((i) => i.channel === channel && i.videoId && !i.live && !i.skip && !i.hold && time(i) <= now());
        if (ready.length) {
          const seen = await publicNow(d, ready.map((i) => i.videoId!));
          for (const i of ready) {
            if (seen.has(i.videoId!)) await note(i.id, { live: true, ...(i.problem?.startsWith(LATE_PUBLIC) ? { problem: null } : {}) });
            else if (!i.problem && time(i) < now() - 30 * 60_000) await refuse(i, `${LATE_PUBLIC} Check it in YouTube Studio.`);
          }
        }
        await moveLive(f()!, reader);
      };
      let there: OnChannel[] | null = null;
      let lists: { id: string; title: string }[] | null = null;
      try {
        await readFolder(f()!, reader, now());
        await settle(channel, BY, now());
        await published();
        const tried = new Set<string>();
        for (;;) {
          if (signal.aborted) throw new Stopped();
          // Read again before each video: it may have been changed, taken off or asked for just now, or everything paused.
          await again();
          if (!f() || (hold[channel] ?? q.run.hold[channel] ?? 0) > now() || heldChannel(q.m, channel)) break;
          const paused = f()!.paused;
          const next = q.items.filter((x) => x.channel === channel && !tried.has(x.id) && (x.videoId ? !paused && extras(x) : (x.now || !paused) && due(x, now())))
            .sort((a, b) => Number(!!b.now) - Number(!!a.now) || (rowInstant(a) ?? Infinity) - (rowInstant(b) ?? Infinity));
          let i: Item | undefined = next[0];
          if (!i) break;
          const id = i.id;
          tried.add(id);
          try {
            await d.token();
            if (!i.videoId) {
              const file = await describe(reader, i.drive.id);
              // Read anew with the folder next time, details and all.
              if (file.size !== i.file.size || file.check !== i.drive.check) continue;
              if (!i.upload && claimed(q, i, now())) throw new Refused("This file was begun from your PC. Finish it there, or remove it from that list, then save this video again.");
              const look = async (fresh: boolean) => {
                if (fresh || !there) there = await onChannel(d, channel);
                const found = findOn(i!, there.filter((v) => !q.items.some((x) => x.videoId === v.id)));
                if (found?.same === "file") { await refuse(i!, "This file is on the channel already.", { skip: true, found }); return false; }
                if (found && !i!.again) { await refuse(i!, "A video with this title is on the channel already. If this is another video, tick that and save it.", { problem: null, found }); return false; }
                return true;
              };
              // A begun upload is asked for first: it may have arrived already.
              if (!i.upload && !(await look(false))) continue;
              const v = await sendVideo(d, i, fromDrive(reader, file), {
                // Before any byte: only if the video is still as it was read, and not taken off.
                save: async (upload) => {
                  const version = await saveItem(i!, { upload }, BY);
                  if (!version) throw new Refused("changed");
                  i = { ...i!, upload, version };
                },
                recheck: async () => { if (!(await look(true))) throw new Refused("told"); },
                progress: () => {},
              }, signal);
              const wrong = wrongSchedule(i, v);
              // One that went up at once has its place in the timetable no more; its own time is now.
              await note(id, { videoId: v.id, upload: undefined, problem: wrong, now: null, slot: null, ...(i.now ? { ...inIndia(now()), late: null } : {}) });
              sent++;
              if (wrong) news.push(`${named(i)}: ${wrong}`);
              i = { ...i, videoId: v.id, problem: wrong ?? undefined };
            }
            if (owed(i)) {
              const wants = (k: "picture" | "subtitles") => !!i![k] && i!.sent?.[k] !== true;
              if (i.playlist && !lists) lists = await playlists(d);
              const full = {
                ...i, videoId: i.videoId!,
                picture: wants("picture") ? { ...i.picture!, blob: await download(reader, i.picture!.drive!, signal) } : undefined,
                subtitles: wants("subtitles") ? { ...i.subtitles!, blob: i.subtitles!.text !== undefined ? new Blob([i.subtitles!.text]) : await download(reader, i.subtitles!.drive!, signal) } : undefined,
              };
              try {
                await sendExtras(d, full, lists ?? [], async (s) => { i = { ...i!, sent: { ...i!.sent, ...s } }; await note(id, { sent: i.sent }); }, signal);
              } catch (e) {
                if (e instanceof Halt) await note(id, { retry: true });
                throw e;
              }
              if (i.retry) await note(id, { retry: null });
              const lost = failed(i);
              if (lost.length) news.push(`${named(i)} is on YouTube, but something is missing: ${lost.join("; ")}.`);
            }
          } catch (e) {
            if (!(e instanceof Refused)) throw e;
            // Too late for its time: the timetable gives it another one below.
            if (e instanceof Late) continue;
            // Changed at that very moment: nothing was sent, and the founder's change stands.
            if (e.message === "changed") tried.delete(id);
            else if (e.message !== "told") await refuse(i, e.message);
          }
        }
        if (sent) await published();
        if (!hold[channel]) { away[channel] = 0; problem[channel] = ""; }
        if ((q.run.hold[channel] ?? 0) > now()) problem[channel] = q.run.problem[channel] ?? "";
      } catch (e) {
        if (e instanceof Stopped || signal.aborted) break;
        stopped(channel, e);
      }
      await settle(channel, BY, now()).catch(() => undefined);
      // Said once: what is still incomplete some time after it came into the folder.
      const open = (await again()).items.filter((i) => i.channel === channel && !i.videoId && !i.skip && !i.told && !i.problem && gaps(i).length && !i.found && now() - i.at > PATIENCE_MS);
      if (open.length) {
        const why = [...new Set(open.flatMap(gaps))].map((w) => w.toLowerCase()).slice(0, 4).join(", ");
        news.push(`${open.length === 1 ? `${named(open[0])} waits` : `${open.length} videos wait, ${named(open[0])} first`}: ${why}.`);
        for (const i of open) await saveItem(i, { told: true }, BY);
      }
    }
  } finally {
    await saveRun((x) => ({ until: 0, at: now(), hold: { ...x.run.hold, ...hold }, problem: { ...x.run.problem, ...problem }, away: { ...x.run.away, ...away } })).catch(() => console.error("[uploads] the end of the run wasn't saved; the next one starts when its time is over"));
    if (news.length) await tell(news).catch(() => console.error("[uploads] the email wasn't sent"));
  }
  return { state: "ran", sent, news };
}
/** A run that the founder asked for: when another one works at that moment, it follows after it. */
export async function runSoon(o: Opts = {}): Promise<Ran> {
  const wait = o.wait ?? pause;
  const signal = o.signal ?? AbortSignal.timeout(WORK_MS);
  for (;;) {
    const r = await runUploads({ ...o, signal });
    if (r.state !== "busy" || signal.aborted) return r;
    await wait(15_000, signal);
  }
}

/** Whether opening the page has the folder read again: not while it is paused, held, limited or being worked on. */
const stale = (q: Queue, channel: string, now: number) => {
  const f = q.folders.find((x) => x.channel === channel);
  return !!f && !f.paused && now - f.read > FRESH_MS && !working(q.run, now) && (q.run.hold[channel] ?? 0) <= now && !heldChannel(q.m, channel);
};
/** Reads one folder for a page that was opened, and nothing else: no upload, no move, nothing made public, no email. */
async function readOnly(channel: string, net: Net, now: () => number): Promise<Done> {
  const until = now() + READ_MS;
  if (!(await saveRun((x) => (stale(x, channel, now()) ? { until, reading: true } : null)))) return { ok: true };
  try {
    const q = await readQueue();
    const f = q.folders.find((x) => x.channel === channel);
    if (f) {
      await readFolder(f, reads(q.link, net), now(), true);
      await settle(channel, BY, now());
    }
    return { ok: true };
  } finally {
    await saveRun((x) => (x.run.reading && x.run.until === until ? { until: 0, reading: false } : null)).catch(() => console.error("[uploads] the end of a reading wasn't saved; the next run starts when its time is over"));
  }
}

/* What the founder asks for on the page ------------------------------------------------------- */
/** Whether the server has something to do at once after this order. */
export const starts = (o: Order) => ["link", "settings", "look", "now", "extras"].includes(o.action) || (o.action === "pause" && !o.paused) || (o.action === "save" && ("hold" in o.patch || "picture" in o.patch));
const reads = (link: Kept, net: Net): Access => access(() => link, net, Date.now)("reader");

export async function obey(o: Order, actor: string, browser: Kept, { net = serverNet, now = Date.now, wait = pause }: Opts = {}): Promise<Done> {
  try {
    if (o.action === "reader") {
      const reader = canKeep() ? readerFrom(o.file) : null;
      if (!reader) return no(400, "That isn't a key file from Google. Choose the .json file that Google downloaded.");
      await saveLink((k) => ({ ...k, reader }), actor);
      return { ok: true };
    }
    if (o.action === "link") {
      const id = /\/folders\/([\w-]{10,120})/.exec(o.folder)?.[1] ?? /^[\w-]{10,120}$/.exec(o.folder)?.[0];
      if (!id) return no(400, "Paste the folder's address. It has /folders/ in it.");
      // From here on the server uploads by itself, so it needs its own copy of the channel's connection.
      const channel = browser.channels.find((x) => x.id === o.channel);
      const client = browser.clients.find((x) => x.id === channel?.client);
      if (channel && client) await saveLink((k) => withChannel(withClient(k, client), channel), actor);
      const { link } = await readQueue();
      if (!link.channels.some((x) => x.id === o.channel)) return no(409, "This channel isn't connected. Connect it again.");
      const to = await resolveFolder(reads(link, net), id);
      await saveFolder(o.channel, (f) => ({ channel: o.channel, ...to, paused: false, times: [...new Set(o.times)].sort(), kids: o.kids, ai: o.ai, read: 0, zips: [], notes: [], ...(f?.id === to.id ? { paused: f.paused } : {}) }), actor);
      await saveRun((x) => ({ problem: { ...x.run.problem, [o.channel]: "" } }), actor);
      return { ok: true };
    }
    if (o.action === "read") return await readOnly(o.channel, net, now);
    if (o.action === "save" || o.action === "now") {
      const q = await readQueue();
      const i = q.items.find((x) => x.id === o.id);
      if (o.action === "now" && i?.held && !i.videoId) return no(409, "This video is on hold. Take it out of the folder On hold in Google Drive first.");
      // On YouTube, and private until its time: the change is made there first.
      if (i?.videoId && i.version === o.version) {
        const p: Patch = o.action === "now" ? { now: true, problem: null } : edited(i, o.patch);
        const only = Object.keys(o.action === "now" ? {} : o.patch);
        const extra = only.every((k) => k === "picture" || k === "playlist");
        if (only.includes("subtitles")) return no(409, "The subtitles are on YouTube already. Change them in YouTube Studio.");
        const next = { ...i, ...p, now: o.action === "now" } as Item & { videoId: string };
        const at = rowInstant(i);
        if (!(extra && only.length) && at !== null && at <= now()) return no(409, "This video is public already. Change it in YouTube Studio.");
        const why = extra && only.length ? [] : missing(next, now());
        if (why.length) return no(409, `${why.join(". ")}.`);
        const held = heldChannel(q.m, i.channel);
        if (held) return no(423, held);
        if (!extra || !only.length) {
          const v = await amendVideo({ ...access(() => q.link, net, now)(i.channel), now, wait }, next);
          const wrong = wrongSchedule(next, v);
          if (wrong) return no(502, wrong);
        }
        const sent = { ...i.sent, ...Object.fromEntries(only.filter((k) => k === "picture" || k === "playlist").map((k) => [k, undefined])) };
        if (!(await saveItem(i, { ...p, now: null, sent, ...(o.action === "now" ? { ...inIndia(now()), hold: false } : {}) }, actor))) return no(409, STALE);
        return { ok: true };
      }
    }
    return await apply(o as Parameters<typeof apply>[0], actor, now());
  } catch (e) {
    if (e instanceof Halt || e instanceof Refused) return no(409, e.message);
    throw e;
  }
}

/** The pictures and subtitles in the folder, to choose from. */
export async function choices(q: Queue, channel: string, net = serverNet): Promise<{ pictures: { name: string; drive: string }[]; subtitles: { name: string; drive: string }[] }> {
  const f = q.folders.find((x) => x.channel === channel);
  const all = f ? await listFolder(reads(q.link, net), f.id) : [];
  const of = (k: string) => all.filter((x) => kindOf(x.name) === k).map((x) => ({ name: x.name, drive: x.id })).slice(0, 500);
  return { pictures: of("picture"), subtitles: of("subtitles") };
}
/** A video's picture or subtitles, for the page. */
export async function fileFor(q: Queue, id: string, what: "picture" | "subtitles", net = serverNet): Promise<Blob | null> {
  const x = q.items.find((i) => i.id === id)?.[what];
  return !x ? null : "text" in x && x.text !== undefined ? new Blob([x.text]) : x.drive ? download(reads(q.link, net), x.drive) : null;
}
/** Google Drive's own picture of a video, only to look at: it is never the video's thumbnail, and nothing keeps it. */
export async function previewFor(q: Queue, id: string, net = serverNet): Promise<Blob | null> {
  const i = q.items.find((x) => x.id === id);
  return i ? preview(reads(q.link, net), i.drive.id) : null;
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

/** What the page shows of one channel. Never a key, an upload's address or a file's place in Drive. */
export function shown(q: Queue, channel: string, now: number) {
  const f = q.folders.find((x) => x.channel === channel);
  return {
    rows: q.items.filter((i) => i.channel === channel).map(({ id, version, upload, picture, subtitles, drive, from: _f, told: _t, ...r }) => { void _f; void _t; return { ...r, id, version, ready: planned({ ...r, upload }), /** Drive may have a preview of it. One in a zip has none. */ preview: !drive.id.includes("!"), ...(upload ? { upload: { url: "", at: upload.at } } : {}), ...(picture ? { picture: { name: picture.name } } : {}), ...(subtitles ? { subtitles: { name: subtitles.name, lang: subtitles.lang } } : {}) }; }),
    folder: f ? { id: f.id, name: f.name, moves: !!f.live, paused: f.paused, times: f.times, kids: f.kids, ai: f.ai, read: f.read, notes: f.notes } : null,
    /** The address the folder is shared with. */
    reader: q.link.reader?.email ?? "",
    busy: working(q.run, now),
    /** Opening the page asks for a reading. */
    stale: stale(q, channel, now),
    problem: q.run.problem[channel] ?? "",
    /** When the channel is tried again after a limit. */
    until: (q.run.hold[channel] ?? 0) > now ? q.run.hold[channel] : null,
  };
}
export type Shown = ReturnType<typeof shown>;
