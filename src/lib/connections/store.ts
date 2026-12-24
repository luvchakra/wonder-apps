import "server-only";
import { randomUUID } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { outlineOf, outlineShape, type OpenColumns, type Outline } from "./outline";
import { readSheets, SheetError } from "./sheet";
import { seal, vaultReady } from "./vault";

/**
 * Uploaded credential sheets (private.connection_secrets, migration 0008). The file is stored
 * sealed; beside it sits its outline, which holds no hidden value. Callers check the dashboard
 * session first. File contents are never logged, and nothing here gives a stored file back.
 */

export type StoredSheet = { id: string; name: string; outline: Outline; uploadedAt: string; uploadedBy: string };
export type SheetsState = { state: "ok" | "no_key" | "not_set_up" | "error"; sheets: StoredSheet[] };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const missing = (e: unknown) => e instanceof Error && e.message.includes("PGRST202");

export async function readStoredSheets(): Promise<SheetsState> {
  if (!writeKey() || !vaultReady()) return { state: "no_key", sheets: [] };
  try {
    const rows = await restRpc<{ id: string; name: string; outline: unknown; uploaded_at: string; uploaded_by: string }[]>("connection_sheets_list", { write_key: writeKey() });
    return { state: "ok", sheets: rows.map((r) => ({ id: r.id, name: r.name, outline: outlineShape.parse(r.outline), uploadedAt: r.uploaded_at, uploadedBy: r.uploaded_by })) };
  } catch (e) {
    if (missing(e)) return { state: "not_set_up", sheets: [] };
    console.error("[connections] read failed");
    return { state: "error", sheets: [] };
  }
}

export type Result = { ok: true } | { ok: false; status: number; error: string };

async function write(fn: string, body: object): Promise<Result> {
  if (!writeKey() || !vaultReady()) return { ok: false, status: 503, error: "Uploading isn't available on this deployment yet." };
  try {
    await restRpc(fn, { write_key: writeKey(), ...body });
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { ok: false, status: 503, error: "The storage for this hasn't been set up in the database yet." };
    console.error(`[connections] ${fn} failed`);
    return { ok: false, status: 502, error: "The database didn't save that. Try again." };
  }
}

export async function storeSheet(name: string, bytes: Uint8Array, open: OpenColumns, actor: string): Promise<Result> {
  if (!vaultReady()) return { ok: false, status: 503, error: "Uploading isn't available on this deployment yet." };
  let outline: Outline;
  try {
    outline = outlineOf(await readSheets(bytes, name), open);
  } catch (e) {
    return { ok: false, status: 400, error: e instanceof SheetError ? e.message : "That file couldn't be read." };
  }
  const id = randomUUID();
  return write("connection_sheet_add", { p_id: id, p_name: name.slice(0, 200), p_sealed: seal(`sheet:${id}`, bytes), p_outline: outline, p_actor: actor });
}

/** Wipes the sealed file and its outline. */
export const removeSheet = (id: string, actor: string) => write("connection_sheet_remove", { p_id: id, p_actor: actor });
