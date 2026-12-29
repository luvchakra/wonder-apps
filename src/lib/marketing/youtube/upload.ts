import { allowanceBack, CUTOFF_MS, LEAD_MS, metadata, rowInstant, sayTime, type OnChannel, type Row } from "./list";

/**
 * Sends one video to YouTube (Data API v3, resumable upload): from the browser that holds the file, or from the
 * server in parts it reads from Google Drive (run.ts). No file is kept on our side. An upload that breaks off goes on from where YouTube has it, and the
 * answer to "did it arrive?" always comes from YouTube, never from a guess, so nothing goes up twice.
 */
export type Call = { method: "GET" | "POST" | "PUT" | "PATCH"; url: string; headers?: Record<string, string>; body?: Blob | string; onProgress?: (sent: number) => void; signal?: AbortSignal; /** The answer is a file: give its bytes too. */ bytes?: boolean; /** With `bytes`: an answer larger than this counts as none. */ most?: number };
/** Status 0: no answer came, whatever the reason. */
export type Answered = { status: number; text: string; header: (name: string) => string | null; blob?: Blob };
export type Net = (c: Call) => Promise<Answered>;
export type Deps = { net: Net; /** A current access token; `fresh` asks for a new one. */ token: (fresh?: boolean) => Promise<string>; now: () => number; wait: (ms: number, signal?: AbortSignal) => Promise<void> };

/** Why the list stops. `limit`: the channel's own daily limit. `day`: the free allowance. `connect`: only the founder can mend it. `away`: no answer came. */
export type Why = "limit" | "day" | "connect" | "away";
/** Something that stops the whole list, not only this video. */
export class Halt extends Error {
  constructor(message: string, readonly why: Why = "away") { super(message); }
}
/** Something wrong with this video alone. */
export class Refused extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
}
/** Its time came first. Another time mends it. */
export class Late extends Refused {}
/** The person pressed Stop. What was sent so far stays with YouTube. */
export class Stopped extends Error {}

const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3";
type Body = Record<string, unknown>;
const parse = (text: string): Body | null => { try { const v: unknown = JSON.parse(text); return v && typeof v === "object" ? (v as Body) : null; } catch { return null; } };

/** YouTube's refusal in plain words. */
export function refusal(a: Answered, now: number): Halt | Refused {
  const e = (parse(a.text)?.error ?? {}) as { message?: unknown; errors?: { reason?: unknown }[]; details?: { reason?: unknown }[] };
  const reasons = [...(e.errors ?? []), ...(e.details ?? [])].map((x) => String(x?.reason ?? ""));
  const is = (...names: string[]) => names.some((n) => reasons.includes(n));
  if (is("uploadLimitExceeded")) return new Halt("YouTube's daily upload limit for this channel is reached. It usually opens again within 24 hours.", "limit");
  if (is("quotaExceeded", "dailyLimitExceeded")) return new Halt(`Today's free YouTube allowance is used up. It starts again at ${sayTime(allowanceBack(now))}.`, "day");
  if (is("accessNotConfigured", "SERVICE_DISABLED")) return new Halt("YouTube Data API v3 isn't switched on in your Google project yet. Switch it on, wait a minute and press Upload again.", "connect");
  if (is("youtubeSignupRequired")) return new Halt("This Google account has no YouTube channel.", "connect");
  if (is("rateLimitExceeded", "userRateLimitExceeded", "RATE_LIMIT_EXCEEDED") || a.status === 429) return new Halt("YouTube isn't taking more uploads right now. If it says so again in an hour, the daily limit is reached and it opens again tomorrow.", "limit");
  if (a.status === 401 || is("authError", "insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT")) return new Halt("YouTube no longer accepts the connection. Connect the channel again.", "connect");
  if (a.status === 0 || a.status >= 500) return new Halt("YouTube can't be reached. Check the internet connection, then press Upload again.");
  const plain: Record<string, string> = {
    invalidTitle: "YouTube doesn't accept this title", invalidDescription: "YouTube doesn't accept this description", invalidTags: "YouTube doesn't accept these tags",
    invalidPublishAt: "YouTube doesn't accept this date and time", invalidCategoryId: "YouTube doesn't accept this category", invalidImage: "YouTube can't read this picture",
    uploadTooLarge: "The file is too large", mediaBodyRequired: "The file is empty",
  };
  const known = reasons.find((r) => Object.hasOwn(plain, r));
  return new Refused(known ? plain[known] : `YouTube said no: ${String(e.message ?? `error ${a.status}`).replace(/<[^>]*>/g, "").slice(0, 200)}`, a.status);
}

/** One call to the API. A token that has run out is renewed once. */
async function api(d: Deps, c: Omit<Call, "headers"> & { type?: string }, signal?: AbortSignal): Promise<Answered> {
  for (let tries = 0; ; tries++) {
    const a = await d.net({ ...c, signal, headers: { Authorization: `Bearer ${await d.token(tries > 0)}`, ...(c.type ? { "Content-Type": c.type } : {}) } });
    if (signal?.aborted) throw new Stopped();
    if (a.status >= 200 && a.status < 300) return a;
    // Reading again is always safe. Anything that writes is sent once; its caller looks before it tries again.
    const again = a.status === 401 ? tries < 1 : c.method === "GET" && (a.status === 0 || a.status >= 500) && tries < 3;
    if (!again) throw refusal(a, d.now());
    if (a.status !== 401) await d.wait(1000 * 2 ** tries, signal);
  }
}
async function read<T>(d: Deps, path: string): Promise<T> {
  const a = await api(d, { method: "GET", url: `${API}/${path}` });
  const body = parse(a.text);
  if (!body) throw new Halt("YouTube's answer couldn't be read. Try again in a minute.");
  return body as T;
}

/** Which of these videos everybody can see now, from YouTube itself. */
export async function publicNow(d: Deps, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await read<{ items?: { id: string; status?: { privacyStatus?: string } }[] }>(d, `videos?part=status&maxResults=50&id=${ids.slice(i, i + 50).map(encodeURIComponent).join(",")}`);
    for (const v of r.items ?? []) if (v.status?.privacyStatus && v.status.privacyStatus !== "private") out.add(v.id);
  }
  return out;
}

const NEWEST = 200;
/** The channel's newest videos, scheduled and private ones included. Throws when they can't be read: then nothing may be uploaded. */
export async function onChannel(d: Deps, channel: string): Promise<OnChannel[]> {
  const ids: string[] = [];
  let page: string | undefined;
  do {
    let r: { items?: { contentDetails?: { videoId?: string } }[]; nextPageToken?: string };
    try {
      r = await read(d, `playlistItems?part=contentDetails&maxResults=50&playlistId=UU${channel.slice(2)}${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`);
    } catch (e) {
      // A channel without any video has no list of uploads yet.
      if (e instanceof Refused && e.status === 404 && !page) return [];
      throw e;
    }
    ids.push(...(r.items ?? []).flatMap((i) => i.contentDetails?.videoId ?? []));
    page = r.nextPageToken;
  } while (page && ids.length < NEWEST);
  const out: OnChannel[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await read<{ items?: { id: string; snippet?: { title?: string }; status?: { publishAt?: string }; fileDetails?: { fileSize?: string } }[] }>(d, `videos?part=snippet,status,fileDetails&maxResults=50&id=${ids.slice(i, i + 50).join(",")}`);
    for (const v of r.items ?? []) out.push({ id: v.id, title: v.snippet?.title ?? "", publishAt: v.status?.publishAt ? Date.parse(v.status.publishAt) : null, fileSize: Number(v.fileDetails?.fileSize ?? 0) });
  }
  return out;
}

export async function playlists(d: Deps): Promise<{ id: string; title: string }[]> {
  const out: { id: string; title: string }[] = [];
  let page: string | undefined;
  do {
    const r: { items?: { id: string; snippet?: { title?: string } }[]; nextPageToken?: string } = await read(d, `playlists?part=snippet&mine=true&maxResults=50${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`);
    out.push(...(r.items ?? []).map((p) => ({ id: p.id, title: p.snippet?.title ?? "" })));
    page = r.nextPageToken;
  } while (page && out.length < 200);
  return out;
}

export type Video = { id: string; status?: { privacyStatus?: string; publishAt?: string } };
type State = { is: "complete"; video: Video } | { is: "part"; from: number } | { is: "gone" };

const videoIn = (a: Answered): Video | null => {
  const v = parse(a.text);
  return v && typeof v.id === "string" ? (v as unknown as Video) : null;
};

const firstMissing = (a: Answered) => { const m = /^bytes=0-(\d+)$/.exec(a.header("Range") ?? ""); return m ? Number(m[1]) + 1 : 0; };
/** How much of a begun upload YouTube has. Keeps asking through a bad connection, and gives up with a Halt, never with a guess. */
export async function received(d: Deps, url: string, size: number, signal?: AbortSignal): Promise<State> {
  for (let tries = 0; ; tries++) {
    const a = await d.net({ method: "PUT", url, headers: { "Content-Range": `bytes */${size}` }, body: "", signal });
    if (signal?.aborted) throw new Stopped();
    if (a.status === 200 || a.status === 201) {
      const video = videoIn(a);
      if (video) return { is: "complete", video };
    }
    if (a.status === 308) return { is: "part", from: firstMissing(a) };
    if (a.status === 404 || a.status === 410) return { is: "gone" };
    if (a.status >= 400 && a.status < 500 && a.status !== 408 && a.status !== 429) throw refusal(a, d.now());
    if (tries >= 5) throw new Halt("YouTube can't be reached. Check the internet connection, then press Upload again: it goes on from where it stopped.");
    await d.wait(1000 * 2 ** tries, signal);
  }
}

/** Where a video's bytes come from. `part` gives them from one byte on: all of them, or as many as the sender can hold. */
export type Source = { size: number; type: string; part: (from: number, signal: AbortSignal) => Promise<Blob> };
export const whole = (file: Blob): Source => ({ size: file.size, type: file.type, part: async (from) => file.slice(from) });

const TOO_LATE = "Its time came before the upload was finished. Choose a later time.";

/**
 * Uploads one video and returns it as YouTube has it. `save` keeps the upload's address before any byte is sent,
 * so that a closed page finds it again. `recheck` looks on the channel before a second start.
 */
export async function sendVideo(d: Deps, row: Row, file: Source, on: { save: (upload: Row["upload"]) => Promise<void>; recheck: () => Promise<void>; progress: (sent: number) => void }, signal: AbortSignal): Promise<Video> {
  const size = file.size;
  const type = file.type || "application/octet-stream";
  const at = rowInstant(row);
  const late = () => at !== null && d.now() > at - CUTOFF_MS;
  let url = row.upload?.url;
  let from = 0;

  /** What to do with an upload that was begun: finished, go on from a byte, or null when it has to begin again. */
  async function look(): Promise<Video | null> {
    const s = await received(d, url!, size, signal);
    if (s.is === "complete") return s.video;
    if (s.is === "gone" || late()) {
      url = undefined;
      await on.save(undefined);
      if (late()) throw new Late(TOO_LATE);
      await on.recheck();
    } else from = s.from;
    return null;
  }
  async function begin() {
    if (at !== null && at < d.now() + LEAD_MS) throw new Late("Its time is less than 15 minutes away. Choose a later time.");
    for (let tries = 0; ; tries++) {
      const a = await d.net({
        method: "POST", url: `${UPLOAD}/videos?uploadType=resumable&part=snippet,status`, signal, body: JSON.stringify(metadata(row)),
        headers: { Authorization: `Bearer ${await d.token(tries > 0)}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": type },
      });
      if (signal.aborted) throw new Stopped();
      const address = a.header("Location");
      if (a.status === 200 && address) {
        if (new URL(address).protocol !== "https:" || !/(^|\.)googleapis\.com$/.test(new URL(address).hostname)) throw new Halt("YouTube answered with an unexpected address. Nothing was sent.");
        url = address;
        from = 0;
        return on.save({ url, at: d.now() });
      }
      // Beginning is safe to repeat: without the file no video exists.
      if (tries >= 3 || !(a.status === 0 || a.status >= 500 || (a.status === 401 && tries < 1))) throw a.status === 200 ? new Halt("YouTube's answer couldn't be read. Try again in a minute.") : refusal(a, d.now());
      if (a.status !== 401) await d.wait(1000 * 2 ** tries, signal);
    }
  }

  if (url) {
    const done = await look();
    if (done) return done;
  }
  for (let stuck = 0, best = from; ; ) {
    if (!url) await begin();
    on.progress(from);
    const bytes = await file.part(from, signal);
    if (signal.aborted) throw new Stopped();
    // Stops by itself shortly before the publish time.
    const cut = new AbortController();
    const stop = () => cut.abort();
    signal.addEventListener("abort", stop);
    const timer = at === null ? null : setTimeout(stop, Math.min(at - CUTOFF_MS - d.now(), 2 ** 31 - 1));
    let a: Answered;
    try {
      a = await d.net({
        method: "PUT", url: url!, body: bytes, signal: cut.signal, onProgress: (n) => on.progress(from + n),
        headers: { "Content-Type": type, ...(bytes.size < size ? { "Content-Range": `bytes ${from}-${from + bytes.size - 1}/${size}` } : {}) },
      });
    } finally {
      if (timer) clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
    if (a.status === 200 || a.status === 201) {
      const v = videoIn(a);
      if (v) return v;
    }
    if (signal.aborted) throw new Stopped();
    // A part arrived; the next one follows at once.
    const got = a.status === 308 ? firstMissing(a) : 0;
    if (got > from && !late()) { from = best = got; stuck = 0; continue; }
    if (a.status >= 400 && a.status < 500 && ![404, 408, 410, 416, 429].includes(a.status)) {
      const why = refusal(a, d.now());
      // The address of a refused upload is of no more use.
      if (!(why instanceof Halt) || /limit/.test(why.message)) await on.save(undefined);
      throw why;
    }
    const done = await look();
    if (done) return done;
    if (from > best) { best = from; stuck = 0; }
    else if (++stuck > 6) throw new Halt("The connection keeps breaking off. Press Upload again later: it goes on from where it stopped.");
    if (url) await d.wait(1000 * 2 ** Math.min(stuck, 5), signal);
  }
}

/** Whether YouTube will do what was asked, from its own answer. Null when it will. */
export function wrongSchedule(row: Row, v: Video): string | null {
  const at = rowInstant(row);
  if (row.now) return v.status?.privacyStatus && v.status.privacyStatus !== "public" ? "YouTube kept it private. Make it public in YouTube Studio." : null;
  if (v.status?.privacyStatus && v.status.privacyStatus !== "private") return "YouTube shows this video as public already. Check it in YouTube Studio.";
  if (at === null) return null;
  const got = v.status?.publishAt ? Date.parse(v.status.publishAt) : null;
  return got === at ? null : got === null ? "It is on YouTube but private, without its date. Set the date in YouTube Studio." : `YouTube has another time for it: ${sayTime(got)}. Change it in YouTube Studio.`;
}

/**
 * Changes a video that is on YouTube and still private: its words, its time, or, with `row.now`, public at once.
 * One that is public already is left alone.
 */
export async function amendVideo(d: Deps, row: Row & { videoId: string }): Promise<Video> {
  type There = { id: string; status?: { privacyStatus?: string; embeddable?: boolean; license?: string; publicStatsViewable?: boolean } };
  const v = (await read<{ items?: There[] }>(d, `videos?part=status&id=${encodeURIComponent(row.videoId)}`)).items?.[0];
  if (!v) throw new Refused("This video is no longer on YouTube.", 404);
  if (v.status?.privacyStatus !== "private") throw new Refused("This video is public already. Change it in YouTube Studio.");
  const m = metadata(row);
  const { embeddable, license, publicStatsViewable } = v.status;
  const body = JSON.stringify({ id: row.videoId, snippet: m.snippet, status: { embeddable, license, publicStatsViewable, ...m.status } });
  // The same change sent twice is still one change.
  for (let tries = 0; ; tries++) {
    try {
      return JSON.parse((await api(d, { method: "PUT", url: `${API}/videos?part=snippet,status`, type: "application/json; charset=UTF-8", body })).text) as Video;
    } catch (e) {
      if (!(e instanceof Halt && e.why === "away") || tries >= 2) throw e;
      await d.wait(1000 * 2 ** tries);
    }
  }
}

/** The picture, subtitles and playlist, after the video. Each is tried by itself; what fails is said and can be tried again. Limits stop the list. */
export async function sendExtras(d: Deps, row: Row & { videoId: string }, lists: { id: string; title: string }[], save: (sent: Row["sent"]) => Promise<void>, signal: AbortSignal): Promise<void> {
  const sent = { ...row.sent };
  let halt: Halt | null = null;
  async function one(key: "picture" | "subtitles" | "playlist", wanted: boolean, go: () => Promise<unknown>) {
    if (!wanted || sent[key] === true || halt) return;
    try {
      await go();
      sent[key] = true;
    } catch (e) {
      if (e instanceof Stopped) throw e;
      sent[key] = e instanceof Error ? e.message : "It didn't work";
      if (e instanceof Halt) halt = e;
    }
    await save({ ...sent });
  }
  const id = encodeURIComponent(row.videoId);
  await one("picture", !!row.picture, () => api(d, { method: "POST", url: `${UPLOAD}/thumbnails/set?videoId=${id}&uploadType=media`, body: row.picture!.blob!, type: /png$/i.test(row.picture!.name) ? "image/png" : "image/jpeg" }, signal));
  await one("playlist", !!row.playlist, async () => {
    const list = lists.find((l) => l.title.trim().toLowerCase() === row.playlist.trim().toLowerCase());
    if (!list) throw new Refused(`There is no playlist called "${row.playlist}" on this channel`);
    // Looked up first: a second press would otherwise add it twice.
    const there = await read<{ items?: unknown[] }>(d, `playlistItems?part=id&playlistId=${encodeURIComponent(list.id)}&videoId=${id}`);
    if (!there.items?.length) await api(d, { method: "POST", url: `${API}/playlistItems?part=snippet`, type: "application/json", body: JSON.stringify({ snippet: { playlistId: list.id, resourceId: { kind: "youtube#video", videoId: row.videoId } } }) }, signal);
  });
  await one("subtitles", !!row.subtitles, async () => {
    const { blob, lang } = row.subtitles!;
    // Looking costs as much as a picture, so only when an earlier try may have arrived.
    if (sent.subtitles) {
      const there = await read<{ items?: { snippet?: { language?: string; trackKind?: string } }[] }>(d, `captions?part=snippet&videoId=${id}`);
      if (there.items?.some((c) => c.snippet?.language === lang && c.snippet.trackKind !== "asr")) return;
    }
    const edge = `part-${row.print.slice(0, 24)}`;
    const body = new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ snippet: { videoId: row.videoId, language: lang, name: "" } })}\r\n--${edge}\r\nContent-Type: application/octet-stream\r\n\r\n`, blob!, `\r\n--${edge}--`]);
    await api(d, { method: "POST", url: `${UPLOAD}/captions?uploadType=multipart&part=snippet`, body, type: `multipart/related; boundary=${edge}` }, signal);
  });
  if (halt) throw halt;
}
