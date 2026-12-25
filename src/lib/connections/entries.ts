import "server-only";
import { randomUUID } from "node:crypto";
import { restRpc } from "@/lib/content/supabase";
import { plan as planShape, storedDetails, tailOf, webLink, type Connection, type LogEntry, type PlanText, type SaveInput } from "./schema";
import { readSheets, type Sheet } from "./sheet";
import { databaseWrite, missingFunction, openStoredFile, storageReady, writeKey, type Result } from "./store";
import { seal, unseal } from "./vault";

/**
 * Connections (private.connections, migration 0012). Callers check the dashboard session first,
 * and `requireFresh` before anything that shows or changes a credential. Nothing here logs a value.
 */

const detailsRef = (id: string) => `connection:${id}`;
const valueRef = (id: string) => `value:${id}`;
const IMPORTER = "Imported from the sheet";

type Row = { id: string; app: string; platform: string; sealed: string; secrets: { id: string; label: string }[]; source: string | null; version: number; updated_at: string; updated_by: string };
const rows = () => restRpc<Row[]>("connections_all", { write_key: writeKey() });

function openDetails(r: Row) {
  try {
    const plain = unseal(detailsRef(r.id), r.sealed);
    return plain && storedDetails.parse(JSON.parse(plain.toString("utf8")));
  } catch {
    return null;
  }
}

export type ConnectionsState = { state: "ok" | "no_key" | "not_set_up" | "error"; connections: Connection[]; log: LogEntry[]; unreadable: number };

export async function readConnections(): Promise<ConnectionsState> {
  const none = { connections: [], log: [], unreadable: 0 };
  if (!storageReady()) return { state: "no_key", ...none };
  try {
    const [all, log] = await Promise.all([rows(), restRpc<LogEntry[]>("connection_log_recent", { write_key: writeKey() })]);
    const connections: Connection[] = [];
    let unreadable = 0;
    for (const r of all) {
      const d = openDetails(r);
      if (d) connections.push({ name: d.name, env: d.env, link: d.link, login: d.login, notes: d.notes, plain: d.plain, id: r.id, app: r.app, platform: r.platform, secrets: r.secrets.map((x) => ({ ...x, tail: d.tails[x.id] ?? "" })), version: r.version, updatedAt: r.updated_at, updatedBy: r.updated_by });
      else unreadable++;
    }
    if (unreadable) console.error(`[connections] ${unreadable} connections couldn't be opened`);
    return { state: "ok", connections, log, unreadable };
  } catch (e) {
    if (missingFunction(e)) return { state: "not_set_up", ...none };
    console.error("[connections] read failed");
    return { state: "error", ...none };
  }
}

const CHANGED = { ok: false, status: 409, error: "This was changed somewhere else since you opened it. Copy anything you typed, then reload." } as const;

/** `kept` holds the endings of values that stay as they are. */
async function store(input: SaveInput, actor: string, source: string | null, kept: Record<string, string> = {}): Promise<Result<{ version: number | null }>> {
  const id = input.id ?? randomUUID();
  const { name, env, link, login, notes, plain } = input;
  const secrets = input.secrets.map((s) => ({ ...s, id: s.id ?? randomUUID() }));
  const tails = Object.fromEntries(secrets.map((s) => [s.id, s.value === null ? (kept[s.id] ?? "") : tailOf(s.value)]));
  return databaseWrite<number | null, { version: number | null }>(
    "connection_save",
    () => ({
      p_id: id,
      p_version: input.id ? input.version : 0,
      p_app: input.app,
      p_platform: input.platform,
      p_sealed: seal(detailsRef(id), Buffer.from(JSON.stringify({ name, env, link, login, notes, plain, tails }))),
      p_secrets: secrets.map((s) => ({ id: s.id, label: s.label, sealed: s.value === null ? null : seal(valueRef(s.id), Buffer.from(s.value)) })),
      p_source: source,
      p_actor: actor,
    }),
    (version) => ({ version }),
  );
}

export async function saveConnection(input: SaveInput, actor: string): Promise<Result> {
  if (input.secrets.some((s) => !s.id && s.value === null)) return { ok: false, status: 400, error: "Fill in every password or key, or remove its row." };
  let kept: Record<string, string> = {};
  if (input.secrets.some((s) => s.value === null) && storageReady()) {
    try {
      const old = (await rows()).find((r) => r.id === input.id);
      kept = (old && openDetails(old)?.tails) || {};
    } catch {
      return { ok: false, status: 502, error: "The database didn't answer. Try again." };
    }
  }
  const r = await store(input, actor, null, kept);
  return r.ok && r.version === null ? CHANGED : r;
}

export async function removeConnection(id: string, version: number, actor: string): Promise<Result> {
  const r = await databaseWrite<boolean, { done: boolean }>("connection_remove", () => ({ p_id: id, p_version: version, p_actor: actor }), (done) => ({ done }));
  return r.ok && !r.done ? CHANGED : r;
}

/** One value, for a signed-in admin. The database records who asked before it hands anything over. */
export async function openValue(connection: string, secret: string, how: "view" | "copy", actor: string): Promise<Result<{ value: string }>> {
  const r = await databaseWrite<string | null, { sealed: string | null }>("connection_value_open", () => ({ p_connection: connection, p_secret: secret, p_how: how, p_actor: actor }), (sealed) => ({ sealed }));
  if (!r.ok) return r;
  if (!r.sealed) return { ok: false, status: 404, error: "That value isn't stored any more. Reload the page." };
  const value = unseal(valueRef(secret), r.sealed);
  if (!value) return { ok: false, status: 500, error: "This value can't be opened: the encryption key has changed since it was saved." };
  return { ok: true, value: value.toString("utf8") };
}

/* ---------- From an uploaded sheet ---------- */

function cellText(sheets: Sheet[], t: PlanText): string {
  if (typeof t === "string") return t;
  const [s, r, c] = t.at.split(":").map(Number);
  let v = sheets[s]?.rows[r]?.[c] ?? "";
  if (t.line !== undefined) v = v.split(/\r?\n/)[t.line] ?? "";
  if (t.after) v = v.slice(v.indexOf(":") + 1).trim().replace(/^"(.*)",?$/, "$1");
  if (t.half) {
    const at = v.lastIndexOf("/");
    if (at < 0) return t.half === "before" ? v.trim() : "";
    v = t.half === "before" ? v.slice(0, at) : v.slice(at + 1);
  }
  return v.trim();
}

/**
 * Carries out the plan written for each sheet. An item's key identifies its connection across
 * sheets, so a corrected sheet updates the same ones. What an admin has edited or removed is left alone.
 */
export async function applyPlans(): Promise<{ saved: number; kept: number; removed: number; failed: number }> {
  const count = { saved: 0, kept: 0, removed: 0, failed: 0 };
  if (!storageReady()) return { ...count, failed: 1 };
  try {
    const plans = await restRpc<{ id: string; name: string; plan: unknown }[]>("connection_sheet_plans", { write_key: writeKey() });
    for (const p of plans) {
      const { items, complete } = planShape.parse(p.plan);
      const sheets = await readSheets(await openStoredFile(p.id), p.name);
      const existing = new Map((await rows()).filter((r) => r.source).map((r) => [r.source, r]));
      const failedBefore = count.failed;
      for (const item of items) {
        const old = existing.get(item.key);
        if (old && old.updated_by !== IMPORTER) {
          count.kept++;
          continue;
        }
        const get = (t: PlanText) => cellText(sheets, t);
        const link = get(item.link);
        const secrets = item.secrets.map((s) => ({ id: null, label: s.label, value: get(s.value) })).filter((s) => s.value);
        const r = await store(
          {
            id: old?.id ?? null,
            version: old?.version ?? 0,
            app: item.app,
            platform: item.platform,
            name: item.name,
            env: item.env,
            link: webLink.safeParse(link).success ? link : "",
            login: get(item.login),
            notes: item.notes.map(get).filter(Boolean).join("\n\n"),
            plain: item.plain.map((f) => ({ label: f.label, value: get(f.value) })).filter((f) => f.value),
            secrets,
          },
          IMPORTER,
          item.key,
        );
        if (!r.ok) count.failed++;
        else if (r.version === null) count.kept++; // removed on the page since
        else count.saved++;
      }
      const listed = new Set(items.map((i) => i.key));
      for (const old of complete && count.failed === failedBefore ? existing.values() : []) {
        if (listed.has(old.source!) || old.updated_by !== IMPORTER) continue;
        const r = await removeConnection(old.id, old.version, IMPORTER);
        if (r.ok) count.removed++;
        else count.failed++;
      }
      if (count.failed === failedBefore) await restRpc("connection_sheet_plan_done", { write_key: writeKey(), p_id: p.id });
    }
  } catch {
    console.error("[connections] a sheet's plan couldn't be carried out");
    count.failed++;
  }
  return count;
}
