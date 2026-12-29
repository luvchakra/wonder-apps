import "server-only";
import { createHash } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { dashboardConfig } from "@/lib/dashboard/config";
import { readPromotions, saveSending } from "@/lib/promotions/store";
import { described, OWN, type Described, type OwnId } from "./kinds";

/**
 * Where the founder's emails go (private.email_*, migration 0024). An address typed on /dashboard/emails wins;
 * until then, and whenever the database doesn't answer, the hosting setting decides, so an alert is never lost
 * to a failed read. An address here never decides who may sign in. Addresses are never logged.
 */
type Read = {
  kinds: { kind: string; data: unknown }[];
  routes: { kind: string; to: string[]; version: number; at: string }[];
  sent: { kind: string; week: number; month: number; last: string }[];
  since: string | null;
};
export type EmailRow = Omit<Described, "to"> & {
  kind: string;
  app: string;
  to: string[];
  /** 0 until an address has been saved here. */
  version: number;
  needed: boolean;
  /** Emails counted in the last 7 and 30 days, and the last one. Null: none counted yet. */
  sent: { week: number; month: number; last: string } | null;
};
export type EmailsState = { state: "ok" | "no_key" | "not_set_up" | "error"; rows: EmailRow[]; since: string | null; unreadable: number };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const read = () => restRpc<Read>("email_read", { write_key: writeKey() });
const PROMO: OwnId = "promo-copy";

/** The hosting settings. */
const settings: Record<Exclude<OwnId, "promo-copy" | "sign-in">, () => string[]> = {
  tickets: dashboardConfig.ticketRecipients,
  accounts: dashboardConfig.noticeRecipients,
  tools: dashboardConfig.noticeRecipients,
  contact: dashboardConfig.contactRecipients,
  weekly: dashboardConfig.recipients,
  monthly: dashboardConfig.recipients,
  releases: () => (dashboardConfig.ticketRecipients().length ? dashboardConfig.ticketRecipients() : dashboardConfig.allowedEmails()),
  uploads: () => (dashboardConfig.ticketRecipients().length ? dashboardConfig.ticketRecipients() : dashboardConfig.allowedEmails()),
  collection: dashboardConfig.allowedEmails,
  progress: dashboardConfig.allowedEmails,
};
export type RoutedId = keyof typeof settings;

/** Who gets these emails now. `off`: the founder emptied the box, which is not the same as never set up. */
export async function routesFor<T extends RoutedId>(...ids: T[]): Promise<Record<T, { to: string[]; off: boolean }>> {
  let routes: Read["routes"] = [];
  if (writeKey()) {
    try {
      routes = (await read()).routes ?? [];
    } catch {
      console.error("[emails] saved addresses not read; using the hosting settings.");
    }
  }
  return Object.fromEntries(
    ids.map((id) => {
      const saved = routes.find((r) => r.kind === `hub:${id}`);
      return [id, { to: saved?.to ?? settings[id](), off: saved?.to.length === 0 }];
    }),
  ) as Record<T, { to: string[]; off: boolean }>;
}

/** Counts one email that has left. A failed count is only logged: the email itself went out. */
export async function countSent(id: OwnId): Promise<void> {
  if (!writeKey()) return;
  await restRpc("email_count", { write_key: writeKey(), p_kind: `hub:${id}` }).catch(() => console.error(`[emails] ${id} not counted`));
}

/** Everything for the page. Never throws: a problem comes back as a state. */
export async function readEmails(): Promise<EmailsState> {
  const none = (state: EmailsState["state"]): EmailsState => ({ state, rows: [], since: null, unreadable: 0 });
  if (!writeKey()) return none("no_key");
  let r: Read;
  try {
    r = await read();
  } catch (e) {
    if (e instanceof Error && e.message.includes("PGRST202")) return none("not_set_up");
    console.error("[emails] read failed");
    return none("error");
  }
  const row = (kind: string, d: Omit<Described, "to">, to: string[], needed = false): EmailRow => {
    const saved = d.fixed || d.url ? undefined : r.routes.find((x) => x.kind === kind);
    const sent = r.sent.find((x) => x.kind === kind);
    return { ...d, kind, app: kind.split(":")[0], to: saved?.to ?? to, version: saved?.version ?? 0, needed, sent: sent ? { week: sent.week, month: sent.month, last: sent.last } : null };
  };
  const rows: EmailRow[] = [];
  const cadence = dashboardConfig.cadence();
  for (const [id, d] of Object.entries(OWN) as [OwnId, (typeof OWN)[OwnId]][]) {
    if (id === "promo-copy") {
      const { mailbox } = await readPromotions();
      if (mailbox) rows.push({ ...row(`hub:${id}`, d, mailbox.copyTo ? [mailbox.copyTo] : []), version: mailbox.version });
      continue;
    }
    const often = (id === "weekly" || id === "monthly") && !cadence.has(id) ? "Not scheduled at present" : d.often;
    rows.push(row(`hub:${id}`, { ...d, often }, id === "sign-in" ? [] : settings[id](), "needed" in d));
  }
  let unreadable = 0;
  for (const k of r.kinds) {
    const p = described.safeParse(k.data);
    if (!p.success) {
      unreadable++;
      continue;
    }
    const { to, ...d } = p.data;
    rows.push(row(k.kind, d, to));
  }
  if (unreadable) console.error(`[emails] ${unreadable} listed emails don't fit their shape`);
  return { state: "ok", rows, since: r.since, unreadable };
}

export type Saved = { ok: true } | { ok: false; status: number; error: string };
export async function saveRoute(kind: string, to: string[], version: number, actor: string): Promise<Saved> {
  const { state, rows } = await readEmails();
  if (state !== "ok") return { ok: false, status: 503, error: "The saved addresses can't be read right now. Nothing was changed." };
  const row = rows.find((r) => r.kind === kind);
  if (!row) return { ok: false, status: 404, error: "This email is no longer on the list. Reload the page." };
  if (row.fixed || row.url) return { ok: false, status: 400, error: "This address can't be changed here." };
  if (row.needed && !to.length) return { ok: false, status: 400, error: "This one needs an address, or messages from people would be lost." };
  if (kind === `hub:${PROMO}`) {
    if (to.length > 1) return { ok: false, status: 400, error: "Copies can go to one address only." };
    const { mailbox } = await readPromotions();
    if (!mailbox) return { ok: false, status: 503, error: "The promotions mailbox can't be read right now. Nothing was changed." };
    return saveSending({ daily: mailbox.daily, copyTo: to[0] ?? "" }, version, actor);
  }
  try {
    const v = await restRpc<number | null>("email_route_set", { write_key: writeKey(), p_kind: kind, p_to: to, p_version: version, p_actor: actor });
    return v ? { ok: true } : { ok: false, status: 409, error: "This was changed somewhere else since you opened it. Reload the page." };
  } catch {
    console.error("[emails] save failed");
    return { ok: false, status: 502, error: "The database didn't save that. Try again." };
  }
}

const sha = (key: string) => createHash("sha256").update(key).digest("hex");
/** Another app lists its emails. Returns the app, or null when the key belongs to none. */
export const listFor = (key: string, emails: (Described & { id: string })[]) => restRpc<string | null>("email_app_list", { write_key: writeKey(), p_sha256: sha(key), p_emails: emails });
/** Another app asks where one of its emails goes, just before sending it. */
export const sendFor = (key: string, id: string) => restRpc<{ app: string; to: string[] | null } | null>("email_app_send", { write_key: writeKey(), p_sha256: sha(key), p_id: id });
