import "server-only";
import { randomUUID } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { OUTLINE_VERSION, outlineOf, outlineShape, type Outline } from "./outline";
import { readSheets, SheetError } from "./sheet";
import { seal, unseal, vaultReady } from "./vault";

/**
 * Uploaded credential sheets (private.connection_secrets, migration 0008). The file is stored
 * sealed; beside it sits its outline, which holds no hidden value. Callers check the dashboard
 * session first. File contents are never logged, and nothing here gives a stored file back.
 */

export type StoredSheet = { id: string; name: string; outline: Outline; uploadedAt: string; uploadedBy: string };
export type SheetsState = { state: "ok" | "no_key" | "not_set_up" | "error"; sheets: StoredSheet[] };

export const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
export const storageReady = () => !!writeKey() && vaultReady();
export const missingFunction = (e: unknown) => e instanceof Error && e.message.includes("PGRST202");

export async function readStoredSheets(): Promise<SheetsState> {
  if (!storageReady()) return { state: "no_key", sheets: [] };
  try {
    const rows = await restRpc<{ id: string; name: string; outline: unknown; uploaded_at: string; uploaded_by: string }[]>("connection_sheets_list", { write_key: writeKey() });
    return { state: "ok", sheets: rows.map((r) => ({ id: r.id, name: r.name, outline: outlineShape.parse(r.outline), uploadedAt: r.uploaded_at, uploadedBy: r.uploaded_by })) };
  } catch (e) {
    if (missingFunction(e)) return { state: "not_set_up", sheets: [] };
    console.error("[connections] read failed");
    return { state: "error", sheets: [] };
  }
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string };

/** `body` is built only once storage is known to be ready, because sealing needs the key. */
export async function databaseWrite<A, T extends object>(fn: string, body: () => object, answer: (a: A) => T): Promise<Result<T>> {
  if (!storageReady()) return { ok: false, status: 503, error: "Connections isn't available on this deployment yet." };
  try {
    return { ok: true, ...answer(await restRpc<A>(fn, { write_key: writeKey(), ...body() })) };
  } catch (e) {
    if (missingFunction(e)) return { ok: false, status: 503, error: "The storage for this hasn't been set up in the database yet." };
    console.error(`[connections] ${fn} failed`);
    return { ok: false, status: 502, error: "The database didn't answer. Try again." };
  }
}
const sheetRef = (id: string) => `sheet:${id}`;
const nothing = () => ({});

export async function storeSheet(name: string, bytes: Uint8Array, actor: string): Promise<Result> {
  let outline: Outline;
  try {
    outline = outlineOf(await readSheets(bytes, name));
  } catch (e) {
    return { ok: false, status: 400, error: e instanceof SheetError ? e.message : "That file couldn't be read." };
  }
  const id = randomUUID();
  return databaseWrite("connection_sheet_add", () => ({ p_id: id, p_name: name.slice(0, 200), p_sealed: seal(sheetRef(id), bytes), p_outline: outline, p_actor: actor }), nothing);
}

/** Wipes the sealed file and its outline. */
export const removeSheet = (id: string, actor: string) => databaseWrite("connection_sheet_remove", () => ({ p_id: id, p_actor: actor }), nothing);

/** A stored file, for this server only: to mask it again or to carry out its plan. */
export async function openStoredFile(id: string): Promise<Uint8Array> {
  const sealed = await restRpc<string | null>("connection_sheet_sealed", { write_key: writeKey(), p_id: id });
  const file = sealed && unseal(sheetRef(id), sealed);
  if (!file) throw new Error("The stored sheet can't be opened.");
  return new Uint8Array(file);
}

/** Masks stored sheets again whose masked copy was made by older rules. The files themselves don't change. */
export async function refreshOutlines(): Promise<{ updated: number; failed: number }> {
  const { state, sheets } = await readStoredSheets();
  if (state !== "ok") return { updated: 0, failed: 1 };
  let updated = 0;
  let failed = 0;
  for (const s of sheets.filter((x) => x.outline.v !== OUTLINE_VERSION)) {
    try {
      await restRpc("connection_sheet_outline_set", { write_key: writeKey(), p_id: s.id, p_outline: outlineOf(await readSheets(await openStoredFile(s.id), s.name)) });
      updated++;
    } catch {
      console.error("[connections] a stored sheet couldn't be masked again");
      failed++;
    }
  }
  return { updated, failed };
}
