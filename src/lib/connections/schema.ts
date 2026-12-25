import { z } from "zod";

/** What a connection holds, shared by the page and the server. A password or key never appears here, only its name. */

const line = (max: number) => z.string().trim().max(max);
export const webLink = line(1000).refine((v) => {
  if (!v) return true;
  try {
    return ["https:", "http:"].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}, "The link must start with https://");

export const details = z.object({
  name: line(120),
  env: z.enum(["", "Live", "Test"]),
  link: webLink,
  login: line(300),
  notes: line(8000),
  /** Values that aren't credentials, such as a project address or a client ID. */
  plain: z.array(z.object({ label: line(120).min(1), value: line(4000) })).max(60),
});
export type Details = z.infer<typeof details>;
/** What is sealed for a connection: its details, and the last characters of each password or key by id. */
export const storedDetails = details.extend({ tails: z.record(z.string(), z.string().max(3)).default({}) });

/** The end of a hidden value, enough to recognise it. A short value gives away less. */
export function tailOf(value: string): string {
  const v = value.trim();
  return v.length >= 8 ? v.slice(-3) : v.length >= 5 ? v.slice(-1) : "";
}

export type Connection = Details & {
  id: string;
  app: string;
  platform: string;
  secrets: { id: string; label: string; tail: string }[];
  version: number;
  updatedAt: string;
  updatedBy: string;
};
export type LogEntry = { at: string; actor: string; action: "view" | "copy" | "add" | "edit" | "remove"; app: string; platform: string; label: string | null };

export const saveInput = details.extend({
  id: z.uuid().nullable(),
  version: z.number().int().min(0),
  app: line(60).min(1),
  platform: line(60).min(1),
  /** `value` null keeps what is stored. */
  secrets: z.array(z.object({ id: z.uuid().nullable(), label: line(120).min(1), value: z.string().min(1).max(20_000).nullable() })).max(60),
});
export type SaveInput = z.infer<typeof saveInput>;

/**
 * How a sheet becomes connections: cell positions ("sheet:row:column", as `readSheets` numbers
 * them), never values. `after` drops everything up to the first colon ("Password: …"), `line`
 * picks one line of a cell, `half` one side of its last slash ("login/password"). An empty cell leaves its field out.
 */
const cell = z.object({ at: z.string().regex(/^\d+:\d+:\d+$/), after: z.boolean().optional(), line: z.number().int().optional(), half: z.enum(["before", "after"]).optional() });
const text = z.union([z.string(), cell]);
export const plan = z.object({
  /** The plan covers everything: imported connections it no longer mentions are removed. */
  complete: z.boolean().default(false),
  items: z.array(
    z.object({
      key: z.string().regex(/^[a-z0-9-]{1,80}$/),
      app: z.string(),
      platform: z.string(),
      name: z.string().default(""),
      env: z.enum(["", "Live", "Test"]).default(""),
      link: text.default(""),
      login: text.default(""),
      notes: z.array(text).default([]),
      plain: z.array(z.object({ label: z.string(), value: text })).default([]),
      secrets: z.array(z.object({ label: z.string(), value: cell })).default([]),
    }),
  ),
});
export type Plan = z.infer<typeof plan>;
export type PlanText = z.infer<typeof text>;
