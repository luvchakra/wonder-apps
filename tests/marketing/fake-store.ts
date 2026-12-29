import type { Answered, Call } from "../../src/lib/marketing/youtube/upload";
import type { FakeYouTube } from "./fake-youtube";

type Rec = { id: string; data: Record<string, unknown>; version: number; updated_at: string };
/** Stand-ins for the database's two marketing functions, Google's token page and Google Drive. */
export class FakeStore {
  records = new Map<string, Rec>();
  /** What the database's history would keep: everything but `sealed`. */
  history: string[] = [];
  /** Runs before a save, to put someone else's change in between. */
  before: ((id: string, patch: Record<string, unknown>) => void) | null = null;
  tokenError: string | null = null;
  down = false;
  files = new Map<string, { name: string; mimeType: string; bytes: Buffer; md5: string; parent: string; /** What Drive read in a video, and the link to its preview. */ video?: object; preview?: string }>();
  /** Drive's previews by their address. */
  previews = new Map<string, { status?: number; bytes?: Buffer; to?: string }>();
  /** What the reader was asked: folders listed and parts of files. */
  asked: string[] = [];
  /** Shared as Viewer only: nothing can be moved. */
  viewer = false;
  reads = 0;

  save(id: string, patch: Record<string, unknown>, version: number): number | null {
    const old = this.records.get(id);
    if ((old?.version ?? 0) !== version) return null;
    const data = { ...old?.data, ...(JSON.parse(JSON.stringify(patch)) as object) };
    this.records.set(id, { id, data, version: version + 1, updated_at: "" });
    this.history.push(JSON.stringify({ ...data, sealed: undefined }));
    return version + 1;
  }
  fetch = (async (u: unknown, o?: RequestInit) => {
    const url = String(u);
    const yes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.includes("/rpc/")) {
      if (this.down) return yes({}, 500);
      const b = JSON.parse(String(o?.body));
      if (url.endsWith("marketing_read")) { this.reads++; return yes({ records: [...this.records.values()], days: [], posts: [], readings: [] }); }
      if (url.endsWith("marketing_save")) { const f = this.before; f?.(b.p_id, b.p_patch); return yes(this.save(b.p_id, b.p_patch, b.p_version)); }
    }
    if (url.startsWith("https://oauth2.googleapis.com/token")) return this.tokenError ? yes({ error: this.tokenError }, 400) : yes({ access_token: "good", expires_in: 3600 });
    throw new Error(`Not known to the stand-in: ${url}`);
  }) as typeof fetch;

  net = (yt: FakeYouTube) => async (c: Call): Promise<Answered> => {
    const u = new URL(c.url);
    const no = (status: number): Answered => ({ status, text: "", header: () => null });
    const p = this.previews.get(c.url);
    if (p) {
      this.asked.push(`preview ${u.hostname} ${c.headers?.Authorization}`);
      return { status: p.status ?? 200, text: "", header: (h) => (h === "Location" ? p.to ?? null : null), blob: p.bytes && new Blob([new Uint8Array(p.bytes)]) };
    }
    if (!u.pathname.startsWith("/drive/")) return yt.answer(c);
    const meta = (id: string) => { const f = this.files.get(id)!; return { id, name: f.name, mimeType: f.mimeType, parents: [f.parent], ...(f.md5 ? { size: String(f.bytes.length), md5Checksum: f.md5 } : {}), ...(f.video ? { videoMediaMetadata: f.video } : {}), hasThumbnail: !!f.preview, ...(f.preview ? { thumbnailLink: f.preview } : {}) }; };
    if (u.pathname.endsWith("/files")) {
      const parents = [...u.searchParams.get("q")!.matchAll(/'([^']+)' in parents/g)].map((x) => x[1]);
      this.asked.push(`list ${parents.join()}`);
      return { ...no(200), text: JSON.stringify({ files: [...this.files.keys()].filter((id) => parents.includes(this.files.get(id)!.parent) && (!u.searchParams.get("q")!.includes("mimeType =") || /folder/.test(this.files.get(id)!.mimeType))).map(meta) }) };
    }
    const id = decodeURIComponent(u.pathname.split("/").pop()!);
    const f = this.files.get(id);
    if (!f) return no(404);
    if (c.method === "PATCH") {
      if (this.viewer) return no(403);
      if (f.parent !== u.searchParams.get("removeParents")) return no(400);
      f.parent = u.searchParams.get("addParents")!;
      this.asked.push(`move ${f.name}`);
      return { ...no(200), text: JSON.stringify({ id }) };
    }
    if (u.searchParams.get("alt") !== "media") return { ...no(200), text: JSON.stringify(meta(id)) };
    this.asked.push(`read ${f.name}`);
    const m = /^bytes=(\d+)-(\d+)$/.exec(c.headers?.Range ?? "");
    return { ...no(m ? 206 : 200), blob: new Blob([new Uint8Array(m ? f.bytes.subarray(Number(m[1]), Number(m[2]) + 1) : f.bytes)]) };
  };
}
