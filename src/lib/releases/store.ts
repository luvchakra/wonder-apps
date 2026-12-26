import "server-only";
import { cache } from "react";
import { restRpc } from "@/lib/content/supabase";
import { change, isApp, type AppId, type Change, type ChangeRow, type Settings } from "./model";

/**
 * Change requests in private.releases (migration 0015). Read and written only here, on the server,
 * with PROGRESS_WRITE_KEY; callers check the dashboard session or the pipeline's token first.
 */
export type ReleasesState = { state: "ok" | "no_key" | "not_set_up" | "error"; changes: ChangeRow[]; unreadable: number };

const writeKey = () => process.env.PROGRESS_WRITE_KEY || "";
type Row = { id: number; app: string; data: unknown; version: number; created_at: string; updated_at: string };

function toRow(r: Row): ChangeRow | null {
  const parsed = change.safeParse(r.data);
  return parsed.success && isApp(r.app) ? { ...parsed.data, id: r.id, app: r.app, version: r.version, createdAt: r.created_at, updatedAt: r.updated_at } : null;
}

/** Never throws: problems come back as a state, and a row that doesn't fit its shape is counted, not hidden. */
export async function readReleases(limit = 40): Promise<ReleasesState> {
  if (!writeKey()) return { state: "no_key", changes: [], unreadable: 0 };
  try {
    const rows = await restRpc<Row[]>("release_list", { write_key: writeKey(), p_limit: limit });
    const changes = rows.map(toRow).filter((c) => c !== null);
    if (changes.length < rows.length) console.error(`[releases] ${rows.length - changes.length} rows don't fit their shape`);
    return { state: "ok", changes, unreadable: rows.length - changes.length };
  } catch (e) {
    if (e instanceof Error && e.message.includes("PGRST202")) return { state: "not_set_up", changes: [], unreadable: 0 };
    console.error("[releases] read failed");
    return { state: "error", changes: [], unreadable: 0 };
  }
}
/** The same read, once per page: the layout's alert and the page itself share it. */
export const readReleasesOnce = cache(() => readReleases());

export type StoredKey = { app: string; sealed: string; last4: string; project_id: string; team_id: string | null; updated_at: string; updated_by: string };
export const readKeys = async (): Promise<StoredKey[]> => (writeKey() ? restRpc<StoredKey[]>("release_keys", { write_key: writeKey() }) : []);
export const saveKey = (app: AppId, k: { sealed: string; last4: string; project: string; team: string | null }, actor: string) =>
  restRpc<null>("release_key_set", { write_key: writeKey(), p_app: app, p_sealed: k.sealed, p_last4: k.last4, p_project: k.project, p_team: k.team, p_actor: actor });

export type Setting = Settings & { app: string; changed_at: string; changed_by: string };
/** The settings of each app's releases: every change, newest first. Throws when they can't be read. */
export const readSettings = async (): Promise<Setting[]> => (writeKey() ? restRpc<Setting[]>("release_settings", { write_key: writeKey() }) : []);
export const saveSettings = (app: AppId, s: Settings, actor: string) => restRpc<null>("release_setting_set", { write_key: writeKey(), p_app: app, p_tests: s.tests, p_holds: s.holds, p_live: s.live, p_actor: actor });

/** One change request, however old. Null when there is none with that number; throws when the database doesn't answer. */
export async function readChange(id: number): Promise<ChangeRow | null> {
  if (!writeKey()) return null;
  const rows = await restRpc<Row[]>("release_get", { write_key: writeKey(), p_id: id });
  return rows[0] ? toRow(rows[0]) : null;
}

/** Adds a change request and returns its number. */
export async function addChange(app: AppId, data: Change): Promise<number> {
  return restRpc<number>("release_save", { write_key: writeKey(), p_id: null, p_app: app, p_data: change.parse(data), p_version: 0 });
}

/** Changes one as it is now, trying again if something else saved in between. `edit` returns null to leave it alone. */
export async function updateChange(id: number, edit: (c: ChangeRow) => Change | null): Promise<ChangeRow | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const c = await readChange(id);
    if (!c) return null;
    const next = edit(c);
    if (!next) return null;
    const data = change.parse(next); // drops the row's own columns
    const saved = await restRpc<number | null>("release_save", { write_key: writeKey(), p_id: id, p_app: c.app, p_data: data, p_version: c.version });
    if (saved !== null) return { ...c, ...data, version: c.version + 1, updatedAt: new Date().toISOString() };
  }
  throw new Error("The change request kept changing while it was being saved.");
}
