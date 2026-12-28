import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { restRpc } from "@/lib/content/supabase";
import { chartProblem } from "./chart";
import { COLLECTIONS, withApproval, type Collection, type Edit, type NewComment, type NewImage, type NewList, type NewTask, type NewTicket, type Plans } from "./schema";
import { linkProblem } from "./ticket-links";
import { describeChange, nextNumber, ticketId, type Activity, type Ticket } from "./tickets";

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

/** The same read, once per page: the layout's reminders and the page itself share it. */
export const readPlansOnce = cache(() => readPlans());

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

const CONFLICT = { ok: false, status: 409, error: "This was changed somewhere else since you opened it. Copy anything you typed, then reload." } as const;
const FULL = { ok: false, status: 413, error: "This ticket is full. Open a new one and mention this number." } as const;
const UNREAD = { ok: false, status: 502, error: "The database didn't answer, so nothing was saved. Try again." } as const;
const entry = (kind: Activity["kind"], text: string, by: string, file?: Activity["file"]): Activity => ({ at: new Date().toISOString(), by, kind, text, ...(file && { file }) });

/** A record holds at most 200,000 bytes (migration 0007). Comments stop first, so edits still have room for their history. */
const MAX_ACTIVITY = { comment: 140_000, change: 170_000 };
const withEntry = (t: Ticket, a: Activity) => {
  const activity = [...(t.activity ?? []), a];
  return Buffer.byteLength(JSON.stringify(activity)) > MAX_ACTIVITY[a.kind] ? null : activity;
};

export async function saveEdit(input: Edit, actor: string): Promise<WriteResult<{ version: number }>> {
  let e: Omit<Edit, "patch"> & { patch: object } = withApproval(input);
  if (input.collection === "issues") {
    // Every change to a ticket is also written into its history, whichever page it came from.
    const { state, plans } = await readPlans();
    if (state === "error") return UNREAD;
    const t = plans.issues.find((x) => x.id === input.id);
    if (t && t.version !== input.version) return CONFLICT;
    const problem = t && linkProblem(t.id, input.patch, plans.issues);
    if (problem) return { ok: false, status: 400, error: problem };
    const text = t && describeChange(t, input.patch);
    if (t && text) {
      const activity = withEntry(t, entry("change", text, actor));
      if (!activity) return FULL; // never a change without its history entry
      e = { ...input, patch: { ...input.patch, activity } };
    }
    const loop = chartProblem(plans, input);
    if (loop) return { ok: false, status: 400, error: loop };
  } else if (["after", "holds", "stages", "start", "due"].some((k) => k in input.patch)) {
    const { state, plans } = await readPlans();
    if (state === "error") return UNREAD;
    const problem = chartProblem(plans, input);
    if (problem) return { ok: false, status: 400, error: problem };
  }
  const r = await write<number | null>("plan_record_save", { p_collection: e.collection, p_id: e.id, p_patch: e.patch, p_version: e.version, p_actor: actor });
  if ("failed" in r) return r.failed;
  if (r.value === null) return CONFLICT;
  return { ok: true, version: r.value };
}

export async function addTask(t: NewTask, actor: string): Promise<WriteResult<{ id: string }>> {
  const id = `u-${randomUUID()}`;
  const r = await write<number | null>("plan_record_save", { p_collection: "tasks", p_id: id, p_patch: { focus: "", ...t, status: "todo", phase: "added", how: "" }, p_version: 0, p_actor: actor });
  if ("failed" in r) return r.failed;
  return { ok: true, id };
}

/** Saves a view of the ticket list under a name. Deleting one only marks it as removed. */
export async function addList(l: NewList, actor: string): Promise<WriteResult<{ id: string }>> {
  const id = `l-${randomUUID()}`;
  const r = await write<number | null>("plan_record_save", { p_collection: "lists", p_id: id, p_patch: l, p_version: 0, p_actor: actor });
  if ("failed" in r) return r.failed;
  return { ok: true, id };
}

/** Gives the ticket the app's next free number. If someone else takes that number first, tries the one after. */
export async function addTicket(input: NewTicket, actor: string): Promise<WriteResult<{ id: string }>> {
  const { state, plans } = await readPlans();
  if (state === "error") return UNREAD;
  if (state === "ok" && !plans.businesses.some((b) => b.id === input.app)) return { ok: false, status: 400, error: "That app isn't on the list." };
  const data = { ...input, status: "todo", focus: "", activity: [entry("change", "Ticket created", actor)] };
  const first = nextNumber(input.app, plans.issues.map((t) => t.id));
  for (let n = first; n < first + 5; n++) {
    const id = ticketId(input.app, n);
    const r = await write<number | null>("plan_record_save", { p_collection: "issues", p_id: id, p_patch: data, p_version: 0, p_actor: actor });
    if ("failed" in r) return r.failed;
    if (r.value !== null) return { ok: true, id };
  }
  return { ok: false, status: 409, error: "Other tickets were being added at the same moment. Try again." };
}

/** The first bytes must match the type, so nothing but a picture is ever stored or served. */
export function isImage({ type, data }: Pick<NewImage, "type" | "data">): boolean {
  const b = Buffer.from(data.slice(0, 24), "base64");
  if (type === "image/png") return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === "image/jpeg") return b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  return b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
}

/** A screenshot's bytes, or null when there is none with that id. */
export async function readFile(id: string): Promise<{ type: string; bytes: Buffer } | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const r = await write<{ type: string; data: string }[]>("ticket_file_get", { p_id: id });
  if ("failed" in r || !r.value?.[0]) return null;
  return { type: r.value[0].type, bytes: Buffer.from(r.value[0].data, "base64") };
}

/** Adds to the end of the ticket as it is now, so a comment never conflicts with someone else's edit. */
export async function addComment(c: NewComment, actor: string): Promise<WriteResult<{ version: number }>> {
  if (c.image && !isImage(c.image)) return { ok: false, status: 400, error: "That file isn't a PNG, JPEG or WebP picture." };
  let file: Activity["file"];
  for (let attempt = 0; attempt < 3; attempt++) {
    const { state, plans } = await readPlans();
    if (state === "error") return UNREAD;
    const t = plans.issues.find((x) => x.id === c.id);
    if (!t) return { ok: false, status: 404, error: "That ticket isn't here." };
    const id = file?.id ?? randomUUID();
    const activity = withEntry(t, entry("comment", c.text, actor, c.image && { id, name: c.image.name }));
    if (!activity) return FULL;
    if (c.image && !file) {
      // Stored first, so a comment never points at a screenshot that isn't there.
      const saved = await write<null>("ticket_file_add", { p_id: id, p_ticket: c.id, p_type: c.image.type, p_data: c.image.data, p_actor: actor });
      if ("failed" in saved) return saved.failed;
      file = { id, name: c.image.name };
    }
    const r = await write<number | null>("plan_record_save", { p_collection: "issues", p_id: c.id, p_patch: { activity }, p_version: t.version, p_actor: actor });
    if ("failed" in r) return r.failed;
    if (r.value !== null) return { ok: true, version: r.value };
  }
  return CONFLICT;
}

export type ImportCounts = { added: number; refreshed: number; kept: number };
export async function importRecords(records: object[], actor: string): Promise<WriteResult<{ counts: ImportCounts }>> {
  const r = await write<ImportCounts>("plan_records_import", { p_records: records, p_actor: actor });
  if ("failed" in r) return r.failed;
  return { ok: true, counts: r.value };
}
