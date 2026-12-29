import type { Answered, Call } from "../../src/lib/marketing/youtube/upload";

type Vid = { id: string; title: string; size: number; publishAt?: string; privacy: string };
/** A stand-in for YouTube that keeps what it is sent, and breaks off when told to. */
export class FakeYouTube {
  videos: Vid[] = [];
  /** YouTube makes a video public at its time by itself. Null: it doesn't. */
  clock: (() => number) | null = null;
  sessions = new Map<string, { meta: { snippet: { title: string }; status: { privacyStatus: string; publishAt?: string } }; size: number; got: number; video?: Vid }>();
  playlistItems: { playlistId: string; videoId: string }[] = [];
  captions: { videoId: string; language: string }[] = [];
  pictures: string[] = [];
  /** The next PUTs of a file: how many of their bytes arrive, and whether the answer gets back. */
  breaks: { bytes: number; answer?: boolean }[] = [];
  /** Uploads that may still begin. */
  limit = Infinity;
  /** Units left; the extras use them up. */
  units = Infinity;
  begun = 0;
  forgetSessions = false;
  noList = false;
  down = false;
  private n = 0;

  private no(status: number, reason: string, message = reason): Answered {
    return { status, text: JSON.stringify({ error: { code: status, message, errors: [{ reason }] } }), header: () => null };
  }
  private yes(body: unknown, headers: Record<string, string> = {}, status = 200): Answered {
    return { status, text: JSON.stringify(body), header: (h) => headers[h] ?? null };
  }
  private view = (v: Vid) => ({ id: v.id, snippet: { title: v.title }, status: this.clock && v.publishAt && Date.parse(v.publishAt) <= this.clock() ? { privacyStatus: "public" } : { privacyStatus: v.privacy, publishAt: v.publishAt }, fileDetails: { fileSize: String(v.size) } });

  answer = async (c: Call): Promise<Answered> => {
    if (this.down) return { status: 0, text: "", header: () => null };
    const u = new URL(c.url);
    const q = u.searchParams;
    const size = typeof c.body === "string" ? c.body.length : (c.body?.size ?? 0);
    const spend = (n: number) => this.units >= n && ((this.units -= n), true);
    if (u.searchParams.has("upload_id")) {
      const s = this.sessions.get(q.get("upload_id")!);
      if (!s || this.forgetSessions) { this.forgetSessions = false; if (s) this.sessions.delete(q.get("upload_id")!); return this.no(404, "notFound"); }
      const range = c.headers?.["Content-Range"];
      const part = (): Answered => ({ status: 308, text: "", header: (h) => (h === "Range" && s.got ? `bytes=0-${s.got - 1}` : null) });
      if (range?.startsWith("bytes */")) return s.video ? this.yes(this.view(s.video)) : part();
      if (s.video) return this.yes(this.view(s.video));
      const from = range ? Number(/^bytes (\d+)-/.exec(range)![1]) : 0;
      if (from !== s.got) throw new Error(`Bytes from ${from}, but YouTube has ${s.got}`);
      const b = this.breaks.shift();
      s.got += Math.min(b?.bytes ?? Infinity, size);
      c.onProgress?.(Math.min(b?.bytes ?? Infinity, size));
      if (s.got === s.size) {
        s.video = { id: `vid${++this.n}`, title: s.meta.snippet.title, size: s.size, publishAt: s.meta.status.publishAt, privacy: s.meta.status.privacyStatus };
        this.videos.unshift(s.video);
      }
      return b && !b.answer ? { status: 0, text: "", header: () => null } : s.video ? this.yes(this.view(s.video)) : part();
    }
    if (c.headers?.Authorization !== "Bearer good") return this.no(401, "authError");
    const path = u.pathname.replace(/^\/(upload\/)?youtube\/v3\//, (_, up) => (up ? "up:" : ""));
    switch (`${c.method} ${path}`) {
      case "POST up:videos": {
        if (this.limit-- <= 0) return this.no(400, "uploadLimitExceeded");
        const id = `s${++this.begun}`;
        this.sessions.set(id, { meta: JSON.parse(String(c.body)), size: Number(c.headers["X-Upload-Content-Length"]), got: 0 });
        return this.yes({}, { Location: `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=${id}` });
      }
      case "GET playlistItems":
        if (q.has("videoId")) return this.yes({ items: this.playlistItems.filter((i) => i.videoId === q.get("videoId") && i.playlistId === q.get("playlistId")) });
        return this.noList ? this.no(404, "playlistNotFound") : this.yes({ items: this.videos.map((v) => ({ contentDetails: { videoId: v.id } })) });
      case "GET videos": return this.yes({ items: this.videos.filter((v) => q.get("id")!.split(",").includes(v.id)).map(this.view) });
      case "PUT videos": {
        if (!spend(50)) return this.no(403, "quotaExceeded");
        const b = JSON.parse(String(c.body));
        const v = this.videos.find((x) => x.id === b.id)!;
        Object.assign(v, { title: b.snippet.title, privacy: b.status.privacyStatus, publishAt: b.status.publishAt });
        return this.yes(this.view(v));
      }
      case "GET playlists": return this.yes({ items: [{ id: "PL1", snippet: { title: "For parents" } }] });
      case "GET captions": return this.yes({ items: this.captions.filter((x) => x.videoId === q.get("videoId")).map((x) => ({ snippet: { language: x.language, trackKind: "standard" } })) });
      case "POST up:thumbnails/set": if (!spend(50)) return this.no(403, "quotaExceeded"); this.pictures.push(q.get("videoId")!); return this.yes({});
      case "POST playlistItems": { if (!spend(50)) return this.no(403, "quotaExceeded"); const s = JSON.parse(String(c.body)).snippet; this.playlistItems.push({ playlistId: s.playlistId, videoId: s.resourceId.videoId }); return this.yes({}); }
      case "POST up:captions": { if (!spend(400)) return this.no(403, "quotaExceeded"); const t = await (c.body as Blob).text(); const s = JSON.parse(/\{.*\}/.exec(t)![0]).snippet; this.captions.push({ videoId: s.videoId, language: s.language }); return this.yes({}); }
    }
    throw new Error(`Not known to the stand-in: ${c.method} ${path}`);
  };
}
