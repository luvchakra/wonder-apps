import { Halt, Refused, type Net, type Source } from "./upload";
import type { Picked } from "./queue";

/** Google Drive for the server's uploads: only files that the founder picked, only read. */
const FILES = "https://www.googleapis.com/drive/v3/files";
const at = (id: string, query: string) => `${FILES}/${encodeURIComponent(id)}?supportsAllDrives=true&${query}`;
/** How much is held at a time. YouTube takes parts in steps of 256 KB. */
export const PART = 8 * 1024 * 1024;
type Access = { net: Net; token: (fresh?: boolean) => Promise<string> };

async function get(d: Access, url: string, headers: Record<string, string> = {}, signal?: AbortSignal) {
  for (let tries = 0; ; tries++) {
    const a = await d.net({ method: "GET", url, headers: { Authorization: `Bearer ${await d.token(tries > 0)}`, ...headers }, signal, bytes: true });
    if (a.status === 200 || a.status === 206) return a;
    if (a.status === 401 && tries < 1) continue;
    if (a.status === 404) throw new Refused("The file is no longer in Google Drive, or this page may no longer read it. Choose it again.", 404);
    if (a.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(a.text)) throw new Halt("Google Drive API isn't switched on in your Google project yet.", "connect");
    if (a.status === 401) throw new Halt("Google Drive no longer gives access. Choose the files again.", "connect");
    if (a.status === 403 && !/rate|quota/i.test(a.text)) throw new Refused("Google Drive doesn't let this file be downloaded.", 403);
    throw new Halt("Google Drive can't be reached.");
  }
}

export async function describe(d: Access, id: string): Promise<Picked> {
  const f = JSON.parse((await get(d, at(id, "fields=id,name,mimeType,size,md5Checksum,trashed"))).text) as { id: string; name: string; mimeType: string; size?: string; md5Checksum?: string; trashed?: boolean };
  if (f.trashed) throw new Refused("The file is in Google Drive's bin.", 404);
  return { id: f.id, name: f.name.slice(0, 200), mimeType: f.mimeType, size: Number(f.size ?? 0), check: f.md5Checksum ?? "" };
}
/** A small file whole: a picture, subtitles or a text. */
export async function download(d: Access, id: string, signal?: AbortSignal): Promise<Blob> {
  return (await get(d, at(id, "alt=media"), {}, signal)).blob!;
}
export function fromDrive(d: Access, f: { id: string; size: number; type: string }): Source {
  return {
    size: f.size,
    type: f.type,
    part: async (from, signal) => {
      const to = Math.min(from + PART, f.size) - 1;
      const { blob } = await get(d, at(f.id, "alt=media"), { Range: `bytes=${from}-${to}` }, signal);
      if (blob?.size !== to - from + 1) throw new Halt("Google Drive's answer was cut short.");
      return blob;
    },
  };
}
