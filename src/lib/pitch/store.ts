import "server-only";
import { restRpc } from "@/lib/content/supabase";
import type { Picture, Pictures } from "./pptx";
import { company as companyShape, pack as packShape, type Change, type Company, type Pack } from "./schema";

/**
 * Investor material (private.pitch_packs, migration 0013). Read and written only here, on the
 * server, with PROGRESS_WRITE_KEY; callers check the dashboard session first. Contents are never
 * logged.
 */
export type PitchState = { state: "ok" | "empty" | "no_key" | "not_set_up" | "error"; packs: Pack[]; company: Company & { version: number }; unreadable: number };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const missing = (e: unknown) => e instanceof Error && e.message.includes("PGRST202");
type Row = { id: string; data: unknown; version: number; updated_at: string };

/** Never throws: a problem comes back as a state, and a document that doesn't fit its shape is counted, not hidden. */
export async function readPitch(): Promise<PitchState> {
  const nobody = { ...companyShape.parse({}), version: 0 };
  const none = (state: PitchState["state"]): PitchState => ({ state, packs: [], company: nobody, unreadable: 0 });
  if (!writeKey()) return none("no_key");
  let rows: Row[];
  try {
    rows = await restRpc<Row[]>("pitch_read", { write_key: writeKey() });
  } catch (e) {
    if (missing(e)) return none("not_set_up");
    console.error("[pitch] read failed");
    return none("error");
  }
  let unreadable = 0;
  let company = nobody;
  const packs: Pack[] = [];
  for (const r of rows) {
    if (r.id === "company") {
      const c = companyShape.safeParse(r.data);
      if (c.success) company = { ...c.data, version: r.version };
      else unreadable++;
      continue;
    }
    const d = packShape.safeParse(r.data);
    if (d.success) packs.push({ ...d.data, id: r.id, version: r.version, updatedAt: r.updated_at });
    else unreadable++;
  }
  if (unreadable) console.error(`[pitch] ${unreadable} documents don't fit their shape`);
  packs.sort((a, b) => a.order - b.order);
  return { state: packs.length ? "ok" : "empty", packs, company, unreadable };
}

export type Saved = { ok: true; version: number } | { ok: false; status: number; error: string };
const no = (status: number, error: string): Saved => ({ ok: false, status, error });

export async function savePitch(c: Change, actor: string): Promise<Saved> {
  if (!writeKey()) return no(503, "Saving isn't available on this deployment (PROGRESS_WRITE_KEY isn't set).");
  let id = "company";
  let patch: object;
  if (c.action === "company") patch = c.company;
  else {
    id = c.id;
    if (id === "company") return no(400, "That change isn't valid.");
    if (c.action === "answers") patch = { answers: c.answers };
    else {
      const { state, packs } = await readPitch();
      if (state === "error") return no(502, "The database didn't answer, so nothing was saved. Try again.");
      const p = packs.find((x) => x.id === id);
      if (!p) return no(404, "That app isn't here.");
      if (c.action === "ready") {
        if (p.hold && c.ready) return no(409, "This deck is on hold, so it can't be marked ready.");
        patch = { ready: c.ready };
      } else {
        if (!p.room.some((r) => r.id === c.item)) return no(404, "That document isn't on the list.");
        // The whole list is replaced, so it must be the list the page was showing.
        if (p.version !== c.version) return no(409, "This was changed somewhere else since you opened it. Reload and try again.");
        patch = { room: p.room.map((r) => (r.id === c.item ? { ...r, status: c.status } : r)) };
      }
    }
  }
  try {
    const v = await restRpc<number | null>("pitch_save", { write_key: writeKey(), p_id: id, p_patch: patch, p_version: c.version, p_actor: actor });
    return v ? { ok: true, version: v } : no(409, "This was changed somewhere else since you opened it. Copy anything you typed, then reload.");
  } catch (e) {
    if (missing(e)) return no(503, "The storage for pitch decks hasn't been set up in the database yet.");
    console.error("[pitch] save failed");
    return no(502, "The database didn't save that. Try again.");
  }
}

export async function readPictures(ids: string[]): Promise<Pictures> {
  const out: Pictures = new Map();
  if (!writeKey() || !ids.length) return out;
  const rows = await restRpc<{ id: string; type: string; w: number; h: number; data: string }[]>("pitch_images_get", { write_key: writeKey(), p_ids: ids });
  for (const r of rows) out.set(r.id, { type: r.type, w: r.w, h: r.h, bytes: Buffer.from(r.data, "base64") } satisfies Picture);
  return out;
}
