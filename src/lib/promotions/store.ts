import "server-only";
import { restRpc } from "@/lib/content/supabase";
import { seal, unseal, vaultReady } from "@/lib/connections/vault";
import { APPS, brand as brandShape, defaultBrand, mailbox as mailboxShape, PER_PERSON, wording as wordingShape, type AppId, type Brand, type Wording } from "./schema";

/**
 * The shared promotional mailbox, each app's brand and the wording (private.promo_*, migration
 * 0016). Server only, with PROGRESS_WRITE_KEY; callers check the dashboard session first. Nothing
 * here logs or stores a recipient's address: the database keeps a keyed hash.
 */
type Row = { id: string; data: unknown; version: number; updated_at: string; updated_by: string };
export type StoredBrand = Brand & { app: AppId; version: number };
export type StoredWording = Wording & { id: string; version: number };
export type Mailbox = { address: string; daily: number; copyTo: string; version: number; updatedAt: string };
export type History = { last24h: number; noContact: number; days: { day: string; app: string; emailId: string; sent: number; failed: number; unsure: number }[] };
export type PromoState = {
  state: "ok" | "no_key" | "no_vault" | "not_set_up" | "error";
  mailbox: Mailbox | null;
  brands: StoredBrand[];
  emails: StoredWording[];
  history: History;
  unreadable: number;
};

const REF = "promotions:mailbox";
const DEFAULT_DAILY = 5;
const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
const missing = (e: unknown) => e instanceof Error && e.message.includes("PGRST202");
const noHistory: History = { last24h: 0, noContact: 0, days: [] };

function shape(rows: Row[]) {
  let unreadable = 0;
  let mailbox: (Mailbox & { sealed: string }) | null = null;
  const brands = new Map<AppId, StoredBrand>(APPS.map((a) => [a.id, { ...defaultBrand(a.id), app: a.id, version: 0 }]));
  const emails: StoredWording[] = [];
  for (const r of rows) {
    if (r.id === "mailbox") {
      const m = mailboxShape.safeParse(r.data);
      if (m.success) mailbox = { ...m.data, version: r.version, updatedAt: r.updated_at };
      else unreadable++;
    } else if (r.id.startsWith("brand-")) {
      const app = APPS.find((a) => `brand-${a.id}` === r.id)?.id;
      const b = brandShape.safeParse(r.data);
      if (app && b.success) brands.set(app, { ...b.data, app, version: r.version });
      else {
        unreadable++;
        // Never fall back to the default look: that would also forget a hold.
        if (app) brands.delete(app);
      }
    } else {
      const w = wordingShape.safeParse(r.data);
      if (w.success) emails.push({ ...w.data, id: r.id.slice("email-".length), version: r.version });
      else unreadable++;
    }
  }
  if (unreadable) console.error(`[promotions] ${unreadable} records don't fit their shape`);
  emails.sort((a, b) => a.title.localeCompare(b.title));
  return { mailbox, brands: [...brands.values()], emails, unreadable };
}

/** Never throws: a problem comes back as a state. The mailbox password never leaves the server. */
export async function readPromotions(): Promise<PromoState> {
  const none = (state: PromoState["state"]): PromoState => ({ state, mailbox: null, brands: [], emails: [], history: noHistory, unreadable: 0 });
  if (!writeKey()) return none("no_key");
  if (!vaultReady()) return none("no_vault");
  try {
    const [rows, history] = await Promise.all([restRpc<Row[]>("promo_read", { write_key: writeKey() }), restRpc<History>("promo_history", { write_key: writeKey() })]);
    const s = shape(rows);
    const m = s.mailbox;
    return { state: "ok", ...s, mailbox: m && { address: m.address, daily: m.daily, copyTo: m.copyTo, version: m.version, updatedAt: m.updatedAt }, history };
  } catch (e) {
    if (missing(e)) return none("not_set_up");
    console.error("[promotions] read failed");
    return none("error");
  }
}

/** What the portal has sent, per day and app; null when it can't be read. */
export const readSends = (): Promise<History["days"] | null> =>
  writeKey() ? restRpc<History>("promo_history", { write_key: writeKey() }).then((h) => h.days, () => { console.error("[promotions] history read failed"); return null; }) : Promise.resolve(null);

/** Everything one email needs, with the mailbox password opened. */
export async function readForSending(id: string): Promise<{ wording: StoredWording; brand: StoredBrand; mailbox: { address: string; daily: number; copyTo: string; password: string } | null } | null> {
  const s = shape(await restRpc<Row[]>("promo_read", { write_key: writeKey() }));
  const wording = s.emails.find((e) => e.id === id && !e.archived);
  const brand = wording && s.brands.find((b) => b.app === wording.app);
  if (!wording || !brand) return null;
  const password = s.mailbox && unseal(REF, s.mailbox.sealed)?.toString("utf8");
  return { wording, brand, mailbox: s.mailbox && password ? { address: s.mailbox.address, daily: s.mailbox.daily, copyTo: s.mailbox.copyTo, password } : null };
}

export type Saved = { ok: true } | { ok: false; status: number; error: string };
async function save(id: string, patch: object, version: number, actor: string): Promise<Saved> {
  if (!writeKey()) return { ok: false, status: 503, error: "Saving isn't available on this deployment." };
  try {
    const v = await restRpc<number | null>("promo_save", { write_key: writeKey(), p_id: id, p_patch: patch, p_version: version, p_actor: actor });
    return v ? { ok: true } : { ok: false, status: 409, error: "This was changed somewhere else since you opened it. Copy anything you typed, then reload." };
  } catch {
    console.error("[promotions] save failed");
    return { ok: false, status: 502, error: "The database didn't save that. Try again." };
  }
}

export const saveMailbox = (address: string, password: string, version: number, actor: string) =>
  save("mailbox", { address, sealed: seal(REF, Buffer.from(password)), ...(version ? {} : { daily: DEFAULT_DAILY }) }, version, actor);
export const saveSending = async (patch: { daily: number; copyTo: string }, version: number, actor: string): Promise<Saved> =>
  version ? save("mailbox", patch, version, actor) : { ok: false, status: 409, error: "Connect the mailbox first." };
export const saveBrand = (app: AppId, b: Brand, version: number, actor: string) => save(`brand-${app}`, b, version, actor);
export const saveWording = (id: string, w: Wording, version: number, actor: string) => save(`email-${id}`, w, version, actor);

export type Claim = { outcome: "ok" | "no_contact" | "already" | "enough" | "limit"; send_id: number | null };
/** Reserves the send before anything leaves, so a repeat or a second open page can't write twice. */
export async function claim(id: string, app: AppId, to: string, daily: number, actor: string): Promise<Claim> {
  const rows = await restRpc<Claim[]>("promo_claim", { write_key: writeKey(), p_email_id: id, p_app: app, p_address: to, p_daily: daily, p_per_person: PER_PERSON, p_actor: actor });
  return rows[0];
}
export const finish = (sendId: number, status: "sent" | "failed" | "unknown") => restRpc("promo_finish", { write_key: writeKey(), p_id: sendId, p_status: status });
export const addNoContact = (addresses: string[], actor: string) => restRpc<number>("promo_no_contact_add", { write_key: writeKey(), p_addresses: addresses, p_actor: actor });
