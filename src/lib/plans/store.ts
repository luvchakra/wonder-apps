import "server-only";
import { randomUUID } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { COLLECTIONS, withApproval, type Collection, type Edit, type NewTask, type Plans } from "./schema";

/**
 * The founder's plans (private.plan_records, migration 0007). Read and written only here, on the
 * server, with PROGRESS_WRITE_KEY; callers check the dashboard session first. Record contents are
 * never logged.
 */

export type PlansState = { state: "ok" | "empty" | "no_key" | "not_set_up" | "error"; plans: Plans; unreadable: number };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const none = () => Object.fromEntries(Object.keys(COLLECTIONS).map((c) => [c, []])) as unknown as Plans;

type Row = { collection: string; id: string; data: unknown; version: number; updated_at: string; updated_by: string };

/** PostgREST answers 404 (PGRST202) for a function that doesn't exist: the migration hasn't been applied. */
const missing = (e: unknown) => e instanceof Error && e.message.includes("PGRST202");

/** Never throws: problems come back as a state, and a record that doesn't fit its shape is counted, not hidden. */
export async function readPlans(): Promise<PlansState> {
  const plans = none();
  if (!writeKey()) return { state: "no_key", plans, unreadable: 0 };
  let rows: Row[];
  try {
    rows = await restRpc<Row[]>("plan_records_all", { write_key: writeKey() });
  } catch (e) {
    if (missing(e)) return { state: "not_set_up", plans, unreadable: 0 };
    console.error("[plans] read failed");
    return { state: "error", plans, unreadable: 0 };
  }
  let unreadable = 0;
  for (const r of rows) {
    const shape = Object.hasOwn(COLLECTIONS, r.collection) ? COLLECTIONS[r.collection as Collection] : null;
    const parsed = shape?.safeParse(r.data);
    if (!parsed?.success) {
      unreadable++;
      continue;
    }
    (plans[r.collection as Collection] as unknown[]).push({ ...parsed.data, id: r.id, version: r.version, updatedAt: r.updated_at, updatedBy: r.updated_by });
  }
  if (unreadable) console.error(`[plans] ${unreadable} records don't fit their shape`);
  return { state: rows.length ? "ok" : "empty", plans, unreadable };
}

export type WriteResult<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string };

async function write<T>(fn: string, body: object): Promise<{ value: T } | { failed: WriteResult<never> }> {
  if (!writeKey()) return { failed: { ok: false, status: 503, error: "Saving isn't available on this deployment (PROGRESS_WRITE_KEY isn't set)." } };
  try {
    return { value: await restRpc<T>(fn, { write_key: writeKey(), ...body }) };
  } catch (e) {
    if (missing(e)) return { failed: { ok: false, status: 503, error: "The plans storage hasn't been set up in the database yet." } };
    console.error(`[plans] ${fn} failed`);
    return { failed: { ok: false, status: 502, error: "The database didn't save that. Try again." } };
  }
}

export async function saveEdit(input: Edit, actor: string): Promise<WriteResult<{ version: number }>> {
  const e = withApproval(input);
  const r = await write<number | null>("plan_record_save", { p_collection: e.collection, p_id: e.id, p_patch: e.patch, p_version: e.version, p_actor: actor });
  if ("failed" in r) return r.failed;
  if (r.value === null) return { ok: false, status: 409, error: "This was changed somewhere else since you opened it. Copy anything you typed, then reload." };
  return { ok: true, version: r.value };
}

export async function addTask(t: NewTask, actor: string): Promise<WriteResult<{ id: string }>> {
  const id = `u-${randomUUID()}`;
  const r = await write<number | null>("plan_record_save", { p_collection: "tasks", p_id: id, p_patch: { ...t, status: "todo", phase: "added", how: "", focus: "" }, p_version: 0, p_actor: actor });
  if ("failed" in r) return r.failed;
  return { ok: true, id };
}

export type ImportCounts = { added: number; refreshed: number; kept: number };
export async function importRecords(records: object[], actor: string): Promise<WriteResult<{ counts: ImportCounts }>> {
  const r = await write<ImportCounts>("plan_records_import", { p_records: records, p_actor: actor });
  if ("failed" in r) return r.failed;
  return { ok: true, counts: r.value };
}
