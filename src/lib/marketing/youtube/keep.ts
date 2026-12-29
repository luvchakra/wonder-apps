import type { Answered, Call } from "./upload";
import type { Row } from "./list";

/** The browser's side of the upload page: its own small database, a file's fingerprint and the requests themselves. */
const DB = "wa-youtube";
const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("rows", { keyPath: "key" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
async function run<T>(mode: IDBTransactionMode, go: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const t = db.transaction("rows", mode);
      const r = go(t.objectStore("rows"));
      // Done only once it is really written.
      t.oncomplete = () => ok(r ? r.result : undefined);
      t.onerror = t.onabort = () => no(t.error);
    });
  } finally {
    db.close();
  }
}
export const allRows = async () => (await run<Row[]>("readonly", (s) => s.getAll())) ?? [];
export const keepRows = (rows: Row[]) => run("readwrite", (s) => { for (const r of rows) s.put(r); });
export const dropRows = (keys: string[]) => run("readwrite", (s) => { for (const k of keys) s.delete(k); });

const EDGE = 1024 * 1024;
/** The same for the same content, whatever the file is called. Reads only its size, beginning and end, so large files take no time. */
export async function fingerprint(file: Blob): Promise<string> {
  const all = await new Blob([`${file.size}:`, file.slice(0, EDGE), file.slice(Math.max(0, file.size - EDGE))]).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", all))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** XMLHttpRequest, because fetch can't say how much of a file was sent. */
export function send(c: Call): Promise<Answered> {
  return new Promise((done) => {
    const none: Answered = { status: 0, text: "", header: () => null };
    if (c.signal?.aborted) return done(none);
    const x = new XMLHttpRequest();
    x.open(c.method, c.url);
    for (const [k, v] of Object.entries(c.headers ?? {})) x.setRequestHeader(k, v);
    if (c.onProgress) x.upload.onprogress = (e) => c.onProgress!(e.loaded);
    x.onload = () => done({ status: x.status, text: x.responseText, header: (n) => x.getResponseHeader(n) });
    x.onerror = x.onabort = x.ontimeout = () => done(none);
    // A file may take hours; a question may not.
    if (typeof c.body !== "object") x.timeout = 60_000;
    c.signal?.addEventListener("abort", () => x.abort(), { once: true });
    x.send(c.body ?? null);
  });
}

export const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); done(); }, { once: true });
  });
