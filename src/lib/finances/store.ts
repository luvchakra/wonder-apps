import "server-only";
import { randomUUID } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { entryData, number, type Bill, type Change, type Entry, type EntryData, type Lock, type NewBill, type Revision } from "./schema";
import { nextOf } from "./sums";

/**
 * Money paid, received and expected (private.finance_*, migration 0027). Server only, with PROGRESS_WRITE_KEY;
 * callers check the dashboard session first. Amounts, names and bills are never logged.
 */
type Row = { id: string; no: number; data: unknown; version: number; created_at: string; updated_at: string; updated_by: string };
type Raw = { entries: Row[]; files: Bill[]; locked_to: string | null };
export type Finances = { state: "ok" | "no_key" | "not_set_up" | "error"; entries: Entry[]; bills: Bill[]; lockedTo: string | null; /** Numbers of entries that don't fit their shape, so totals are short. */ unreadable: number[] };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const message = (e: unknown) => (e instanceof Error ? e.message : "");

/** Never throws: a problem comes back as a state. */
export async function readFinances(): Promise<Finances> {
  const none = (state: Finances["state"]): Finances => ({ state, entries: [], bills: [], lockedTo: null, unreadable: [] });
  if (!writeKey()) return none("no_key");
  try {
    const raw = await restRpc<Raw>("finance_read", { write_key: writeKey() });
    const entries: Entry[] = [];
    const unreadable: number[] = [];
    for (const r of raw.entries) {
      const d = entryData.safeParse(r.data);
      if (d.success) entries.push({ ...d.data, id: r.id, no: r.no, version: r.version, createdAt: r.created_at, updatedAt: r.updated_at, updatedBy: r.updated_by });
      else unreadable.push(r.no);
    }
    if (unreadable.length) console.error(`[finances] ${unreadable.length} entries don't fit their shape`);
    return { state: "ok", entries, bills: raw.files, lockedTo: raw.locked_to, unreadable };
  } catch (e) {
    if (message(e).includes("PGRST202")) return none("not_set_up");
    console.error("[finances] read failed");
    return none("error");
  }
}

/** Every version of one entry, or of all of them. Null when it can't be read. */
export async function readHistory(entry: string | null): Promise<{ changes: Revision[]; locks: Lock[] } | null> {
  if (!writeKey()) return null;
  return restRpc<{ changes: Revision[]; locks: Lock[] }>("finance_history", { write_key: writeKey(), p_entry: entry }).catch(() => {
    console.error("[finances] history read failed");
    return null;
  });
}

export async function readBill(id: string): Promise<{ name: string; type: string; bytes: Buffer } | null> {
  if (!writeKey() || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const rows = await restRpc<{ name: string; type: string; data: string }[]>("finance_file_get", { write_key: writeKey(), p_id: id }).catch(() => null);
  return rows?.[0] ? { name: rows[0].name, type: rows[0].type, bytes: Buffer.from(rows[0].data, "base64") } : null;
}

/** The first bytes must match the type, so nothing but a PDF or a picture is stored or served. */
export function isBill({ type, data }: Pick<NewBill, "type" | "data">): boolean {
  const s = Buffer.from(data.slice(0, 24), "base64").toString("latin1");
  if (type === "application/pdf") return s.startsWith("%PDF-");
  if (type === "image/png") return s.startsWith("\x89PNG\r\n\x1a\n");
  if (type === "image/jpeg") return s.startsWith("\xff\xd8\xff");
  return s.startsWith("RIFF") && s.slice(8, 12) === "WEBP";
}

export type Done = { ok: true; no?: number; version?: number; next?: string } | { ok: false; status: number; error: string };
const no = (status: number, error: string): Done => ({ ok: false, status, error });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What may follow what. Done and cancelled entries stay in the books. */
function refused(old: Entry | undefined, data: EntryData, entries: Entry[], id: string): Done | null {
  if (old?.state === "cancelled") return no(400, "A cancelled entry stays as it is. Add a new one.");
  if (old?.state === "paid" && data.state === "planned") return no(400, "This is already done. If that was a mistake, cancel it and add a new one.");
  if (!old && data.state === "cancelled") return no(400, "Nothing to cancel.");
  const twin = data.state !== "cancelled" && data.billNo && entries.find((e) => e.id !== id && e.state !== "cancelled" && e.dir === data.dir && same(e.billNo, data.billNo) && same(e.party, data.party));
  return twin ? no(409, `This bill is already entered as ${number(twin.no)}.`) : null;
}

export async function apply(c: Change, actor: string): Promise<Done> {
  if (!writeKey()) return no(503, "Saving isn't available on this deployment.");
  const key = { write_key: writeKey(), p_actor: actor };
  try {
    if (c.action === "close") {
      await restRpc("finance_lock", { ...key, p_day: c.day });
      return { ok: true };
    }
    if (c.action === "hide") {
      await restRpc("finance_file_hide", { ...key, p_id: c.id });
      return { ok: true };
    }
    if (c.action === "file") {
      if (!isBill(c.file)) return no(400, "That file isn't a PDF or a picture.");
      await restRpc("finance_file_add", { ...key, p_id: randomUUID(), p_entry: c.entry, p_name: c.file.name, p_type: c.file.type, p_data: c.file.data });
      return { ok: true };
    }
    const now = await readFinances();
    if (now.state !== "ok") return no(502, "The database didn't answer, so nothing was saved. Try again.");
    const old = now.entries.find((e) => e.id === c.id);
    const wrong = refused(old, c.data, now.entries, c.id);
    if (wrong) return wrong;
    // Paid for the first time: the next one of a repeating cost is added in the same step.
    const next = c.data.state === "paid" && old?.state !== "paid" ? nextOf(c.data) : null;
    const saved = await restRpc<{ no: number; version: number } | null>("finance_save", { ...key, p_id: c.id, p_data: c.data, p_version: c.version, p_next_id: next && randomUUID(), p_next: next });
    return saved ? { ok: true, ...saved, ...(next && { next: next.date }) } : no(409, "This was changed somewhere else since you opened it. Copy anything you typed, then reload.");
  } catch (e) {
    if (message(e).includes("period closed")) return no(409, "That date is in a period you closed. Open the period again under GST and audit, or use a later date.");
    console.error("[finances] save failed");
    return no(502, "The database didn't save that. Try again.");
  }
}
