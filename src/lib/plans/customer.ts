import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { restRpc } from "@/lib/content/supabase";
import { HOSTS } from "@/lib/releases/hosting";
import { CUSTOMER_KIND, type CustomerKind } from "./schema";
import { withoutPrivate } from "./ticket-prompt";

/**
 * Feedback and complaints from our apps, as tickets (migration 0026; docs/dashboard/README.md, Customer tickets).
 * The message is written by anyone at all: it is only ever shown as text, never followed, never emailed and never
 * logged. It stays out of the ticket's own record.
 */
const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const ref = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

/** Plain text only: no control characters, and none of the marks that make text show in another order than it is stored. */
const clean = (s: string) => s.replace(/\r\n?|[\u2028\u2029\v\f]/g, "\n").replace(/(?![\n\t])\p{Cc}|[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "").replace(/\n{4,}/g, "\n\n\n").trim();
const text = z.string().max(9000).transform(clean).refine((s) => s.length > 0 && [...s].length <= 4000, "1 to 4000 characters.");

export const customerCall = z.union([
  z.strictObject({ ping: z.literal(true) }),
  z.strictObject({ forget: ref }),
  z.strictObject({ ref, kind: z.enum(CUSTOMER_KIND), text, at: z.iso.datetime({ offset: true }), link: z.url({ protocol: /^https$/ }).max(500).optional() }),
]);
type Message = Extract<z.infer<typeof customerCall>, { ref: string }>;

/** Which app holds this key, or null. */
export const appOfKey = (key: string) => restRpc<string | null>("customer_app", { write_key: writeKey(), p_sha256: sha(key) });

/** The link must be the app's own page, so a message can't lead anywhere else. */
export function ownLink(app: string, link: string): boolean {
  const u = new URL(link);
  return Object.hasOwn(HOSTS, app) && u.host === HOSTS[app as keyof typeof HOSTS] && !u.username && !u.password;
}

/** Indian mobile numbers are often written without +91, so they go too. */
const masked = (s: string) => withoutPrivate(s).replace(/(?<![\w-])0?[6-9]\d{4}[ -]?\d{5}(?![\w-])/g, "[phone number removed]");

const TITLE: Record<CustomerKind, string> = { feedback: "Customer feedback", complaint: "Customer complaint", problem: "Problem reported by a customer", idea: "Idea from a customer", question: "Question from a customer", other: "Message from a customer" };

/** The ticket without the customer's words: its title and next step reach the emails. */
export function customerTicket(app: string, m: Message, now = new Date()) {
  const at = new Date(Math.min(Date.parse(m.at), now.getTime()));
  const day = at.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const urgent = m.kind === "complaint" || m.kind === "problem";
  return {
    title: `${TITLE[m.kind]}, ${day}`,
    app,
    type: "customer",
    customer: { kind: m.kind, ref: m.ref, at: at.toISOString() },
    pri: urgent ? 1 : 2,
    status: "todo",
    who: "claude",
    next: "Read the customer's message on the ticket's page and decide what to do.",
    waits: "Nobody.",
    focus: "",
    activity: [{ at: now.toISOString(), by: "A customer", kind: "change", text: "Ticket created from a message sent in the app" }],
  };
}

export type Added = { ticket: string; created: boolean } | { limited: true };
export const addCustomerTicket = (app: string, m: Message) =>
  restRpc<Added>("customer_ticket_add", { write_key: writeKey(), p_app: app, p_ref: m.ref, p_body: masked(m.text), p_link: m.link ?? null, p_ticket: customerTicket(app, m) });

export const forgetMessage = (app: string, r: string) => restRpc<boolean>("customer_message_forget", { write_key: writeKey(), p_app: app, p_ref: r });

/** Takes out what is older than 12 months, as the apps' privacy pages promise. Never throws: the next run tries again. */
export async function expireMessages(): Promise<void> {
  try {
    await restRpc<number>("customer_messages_expire", { write_key: writeKey() });
  } catch {
    console.error("[customer] old messages weren't removed");
  }
}

type Row = { ticket: string; body: string | null; link: string | null };

/** What the customer wrote. `text` null: removed on request or after 12 months. Undefined: it couldn't be read. */
export async function readMessage(ticket: string): Promise<{ text: string | null; link: string | null } | undefined> {
  try {
    const [r] = await restRpc<Row[]>("customer_messages_read", { write_key: writeKey(), p_ticket: ticket });
    return r && { text: r.body, link: r.link };
  } catch {
    console.error("[customer] a message couldn't be read");
  }
}

/** The start of each message, by ticket. Empty when it can't be read: the list works without it. */
export async function readExcerpts(): Promise<Record<string, string>> {
  try {
    const rows = await restRpc<Row[]>("customer_messages_read", { write_key: writeKey() });
    return Object.fromEntries(rows.map((r) => [r.ticket, r.body ?? ""]));
  } catch {
    console.error("[customer] the messages couldn't be read");
    return {};
  }
}
