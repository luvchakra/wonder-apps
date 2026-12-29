import { z } from "zod";
import { chatAddress } from "@/lib/dashboard/chat-links";

/**
 * The shape of the founder's plan records. The content itself is private and lives only in the
 * database (migration 0007): never put any of it in this repository, which is public.
 */

const text = (max: number) => z.string().max(max);
const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]);
const status = z.enum(["todo", "doing", "waiting", "done"]);
const ticketStatus = z.enum(["todo", "doing", "waiting", "you", "lawyer", "accountant", "company", "customer", "check", "done"]);
const focus = z.enum(["live", "market", ""]);
const owner = z.enum(["you", "claude", "pro", "both"]);
const type = z.enum(["bug", "feature", "task", "customer"]);
/** What a customer sent. The message itself is never in the ticket (migration 0026). */
export const CUSTOMER_KIND = ["feedback", "complaint", "problem", "idea", "question", "other"] as const;
export type CustomerKind = (typeof CUSTOMER_KIND)[number];
const customer = z.object({ kind: z.enum(CUSTOMER_KIND), ref: text(100), at: text(40) });
const pri = z.number().int().min(0).max(2);
const severity = z.number().int().min(0).max(2);
const activity = z.array(z.object({ at: text(40), by: text(200), kind: z.enum(["comment", "change"]), text: text(4000), file: z.object({ id: z.uuid(), name: text(120) }).optional() }));
const links = z.array(z.string().regex(/^[a-z0-9_-]{1,80}$/)).max(30);
/** What an item on the Go live chart waits for: "tasks/x", "issues/x", "decisions/x", or an app's "businesses/x/safe", "…/charge" or "…/<stage id>". */
const after = z.array(z.string().regex(/^(tasks|issues|decisions)\/[A-Za-z0-9_-]{1,80}$|^businesses\/[A-Za-z0-9_-]{1,80}\/[a-z0-9-]{1,40}$/)).max(30);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** A stretch of an app's plan on the chart, such as a pilot. */
const stage = z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), title: text(300).min(1), start: day, end: day, after: after.optional() }).refine((s) => s.start <= s.end, "It ends before it starts.");
const stages = z.array(stage).max(40);
const holds = z.object({ safe: after, charge: after });
const approval = z.enum(["pending", "approved", "declined"]);

const golive = z.object({ safe: date, charge: date, gate: text(500) });
const gtm = z.object({ who: text(1000), offer: text(1000), channel: text(1000), weekly: text(1000), gate: text(1000), stop: text(1000) });

/** What each collection must hold. Unknown fields are kept, so the import loses nothing. */
export const COLLECTIONS = {
  businesses: z.looseObject({ name: text(80), order: z.number(), golive: golive.optional(), gtm: gtm.optional(), stages: stages.optional(), holds: holds.optional(), chat: chatAddress }),
  tasks: z.looseObject({ title: text(300), biz: text(40), owner, status, due: date.optional(), how: text(4000).optional(), focus: focus.optional(), start: date.optional(), after: after.optional(), removed: z.boolean().optional() }),
  issues: z.looseObject({ title: text(300), app: text(40), who: owner, status: ticketStatus, fix: text(4000).optional(), why: text(4000).optional(), pri: z.number().optional(), focus: focus.optional(), type: type.optional(), severity: severity.optional(), next: text(1000).optional(), waits: text(300).optional(), ask: text(500).optional(), parked: z.boolean().optional(), due: date.optional(), remind: date.optional(), area: text(80).optional(), blockedBy: links.optional(), start: date.optional(), after: after.optional(), related: links.optional(), customer: customer.optional(), activity: activity.optional(), chat: chatAddress }),
  decisions: z.looseObject({ q: text(500), why: text(2000).optional(), options: z.array(text(300)), answer: text(300), note: text(4000), order: z.number().optional(), focus: focus.optional(), start: date.optional(), due: date.optional(), after: after.optional() }),
  drafts: z.looseObject({ title: text(200), subject: text(300), body: text(20_000), status: approval, note: text(4000), order: z.number() }),
  prices: z.looseObject({ title: text(200), amount: text(100), detail: text(2000), status: approval, note: text(4000), order: z.number() }),
  documents: z.looseObject({ title: text(200), markdown: text(150_000), order: z.number() }),
  firms: z.looseObject({ name: text(200), trade: text(80), city: text(80), group: text(40), order: z.number(), mark: z.enum(["", "keep", "skip"]), note: text(2000), website: text(500).optional(), email: text(200).optional(), phone: text(60).optional(), shows: text(1000).optional(), contracts: text(200).optional() }),
  ready: z.looseObject({ cells: z.array(z.object({ s: text(10), t: text(500) })) }),
  keys: z.looseObject({ items: z.array(z.object({ n: text(200), g: text(80), s: text(20) })) }),
  log: z.looseObject({ at: date, text: text(4000) }),
  /** A named view of the ticket list: its filters and order as the page's address has them, and the search words. */
  lists: z.looseObject({ name: text(60), query: text(1000), q: text(200), removed: z.boolean().optional() }),
} as const;

export type Collection = keyof typeof COLLECTIONS;
export type RecordOf<C extends Collection> = z.infer<(typeof COLLECTIONS)[C]> & { id: string; version: number; updatedAt: string; updatedBy: string };
export type Plans = { [C in Collection]: RecordOf<C>[] };

const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const listName = z.string().trim().min(1).max(60);
const base = { id, version: z.number().int().min(1) };
const some = <T extends z.ZodRawShape>(shape: T) => z.strictObject(shape).partial().refine((p) => Object.keys(p).length > 0, "Nothing to change.");

/** The only changes the page can make. Everything else in a record is read-only. */
export const edit = z.discriminatedUnion("collection", [
  z.strictObject({ ...base, collection: z.literal("businesses"), patch: some({ golive, gtm, stages, holds }) }),
  z.strictObject({ ...base, collection: z.literal("tasks"), patch: some({ status, focus, due: date, title: text(300).min(1), how: text(4000), owner, biz: text(40).min(1), start: date, after, removed: z.boolean() }) }),
  z.strictObject({ ...base, collection: z.literal("issues"), patch: some({ status: ticketStatus, focus, title: text(300).min(1), fix: text(4000), why: text(4000), type, pri, severity, who: owner, next: text(1000), waits: text(300), ask: text(500), parked: z.boolean(), due: date, remind: date, area: text(80), blockedBy: links, related: links, start: date, after }) }),
  z.strictObject({ ...base, collection: z.literal("decisions"), patch: some({ answer: text(300), note: text(4000), focus, q: text(500).min(1), start: date, due: date, after }) }),
  z.strictObject({ ...base, collection: z.literal("drafts"), patch: some({ subject: text(300), body: text(20_000).min(1), note: text(4000), status: approval }) }),
  z.strictObject({ ...base, collection: z.literal("prices"), patch: some({ amount: text(100).min(1), detail: text(2000), note: text(4000), status: approval }) }),
  z.strictObject({ ...base, collection: z.literal("documents"), patch: some({ title: text(200).min(1), markdown: text(150_000).min(1) }) }),
  z.strictObject({ ...base, collection: z.literal("firms"), patch: some({ mark: z.enum(["", "keep", "skip"]), note: text(2000) }) }),
  z.strictObject({ ...base, collection: z.literal("lists"), patch: some({ name: listName, query: text(1000), q: text(200), removed: z.boolean() }) }),
]);
export type Edit = z.infer<typeof edit>;

export const newTask = z.strictObject({ title: z.string().trim().min(1).max(300), biz: text(40), owner, due: date, start: date.optional(), focus: focus.optional() });
export type NewTask = z.infer<typeof newTask>;

export const newTicket = z.strictObject({ title: z.string().trim().min(1).max(300), app: z.string().regex(/^[a-z]{1,30}$/), type, pri, severity, who: owner, next: text(1000), due: date, fix: text(4000), why: text(4000) });
export type NewTicket = z.infer<typeof newTicket>;
export const newList = z.strictObject({ name: listName, query: text(1000), q: text(200) });
export type NewList = z.infer<typeof newList>;
/** A screenshot, base64. The page shrinks it first; the limit keeps the request and the database row small. */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_IMAGE = 1_400_000;
const image = z.strictObject({ name: z.string().trim().min(1).max(120), type: z.enum(IMAGE_TYPES), data: z.base64().min(1).max(Math.ceil(MAX_IMAGE / 3) * 4) });
export type NewImage = z.infer<typeof image>;
export const newComment = z.strictObject({ id, text: z.string().trim().max(4000), image: image.optional() }).refine((c) => c.text || c.image, "Nothing to add.");
export type NewComment = z.infer<typeof newComment>;

/** An import file: { records: [{ collection, id, data }] }, each checked against its collection. */
export function parseImport(input: unknown): { ok: true; records: { collection: Collection; id: string; data: object }[] } | { ok: false; error: string } {
  const shell = z.object({ records: z.array(z.object({ collection: z.string(), id, data: z.record(z.string(), z.unknown()) })).min(1).max(2000) }).safeParse(input);
  if (!shell.success) return { ok: false, error: "That isn't a plans file." };
  const seen = new Set<string>();
  for (const r of shell.data.records) {
    const where = `${r.collection}/${r.id}`;
    if (!Object.hasOwn(COLLECTIONS, r.collection)) return { ok: false, error: `Unknown kind of record: ${where}.` };
    if (seen.has(where)) return { ok: false, error: `Listed twice: ${where}.` };
    seen.add(where);
    const check = COLLECTIONS[r.collection as Collection].safeParse(r.data);
    if (!check.success) return { ok: false, error: `${where}: ${check.error.issues[0].path.join(".")} is not right.` };
  }
  return { ok: true, records: shell.data.records as { collection: Collection; id: string; data: object }[] };
}

/**
 * An approval covers the exact words approved. Changing the words without approving them in the
 * same step puts the record back to waiting.
 */
export function withApproval(e: Edit): Edit {
  if (e.collection === "drafts" && !e.patch.status && (e.patch.subject !== undefined || e.patch.body !== undefined)) return { ...e, patch: { ...e.patch, status: "pending" } };
  if (e.collection === "prices" && !e.patch.status && (e.patch.amount !== undefined || e.patch.detail !== undefined)) return { ...e, patch: { ...e.patch, status: "pending" } };
  return e;
}
