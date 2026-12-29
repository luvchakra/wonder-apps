import "server-only";
import { restRpc } from "@/lib/content/supabase";
import { readTotals } from "@/lib/dashboard/db";
import { memberRows, type AppMembers, type MemberRow } from "./members";
import { APPS, type AppId } from "./schema";

/** Reads each app's totals through its read-only role and keeps them (private.member_sources, migration 0020). */
const CONNECTIONS: Partial<Record<AppId, { slug: string; envVar: string }>> = {
  wonderhome: { slug: "wonderhome", envVar: "WONDERHOME_DATABASE_URL" },
  wonderworks: { slug: "wonderworks", envVar: "WONDERWORKS_DATABASE_URL" },
  wondercreator: { slug: "wondercreator", envVar: "WONDERCREATOR_DATABASE_URL" },
  wonderark: { slug: "wonderark", envVar: "WONDERARK_DATABASE_URL" },
  wonderid: { slug: "wonderid", envVar: "WONDERID_DATABASE_URL" },
  waysofwise: { slug: "waysofwise", envVar: "WAYSOFWISE_DATABASE_URL" },
};
/** WonderApps itself has no members. */
export const MEMBER_APPS = APPS.filter((a) => a.id in CONNECTIONS);

const SQL = `SELECT to_char(day, 'YYYY-MM-DD') AS day, source, medium, campaign, landing, sum(members)::int AS members
FROM wonderapps_dashboard.new_members_by_source
WHERE members > 0
GROUP BY 1, 2, 3, 4, 5`;

const key = () => process.env.PROGRESS_WRITE_KEY || "";
type Row = { app: AppId; rows: unknown; at: string; ok_at: string | null; problem: string | null };

/** Never throws. An empty list also means "not set up" or "couldn't be read"; the page then says there is nothing yet. */
export async function readMembers(): Promise<AppMembers[]> {
  if (!key()) return [];
  try {
    const l = await restRpc<Row[]>("member_sources_read", { write_key: key() });
    return l.map((r) => {
      const rows = memberRows(r.rows);
      return { app: r.app, rows: rows ?? [], at: r.at, okAt: rows ? r.ok_at : null, problem: rows ? r.problem : "The stored numbers have an unexpected shape." };
    });
  } catch {
    console.error("[marketing] members couldn't be read");
    return [];
  }
}

/** One app's totals as they are now, or why there are none. */
export async function readApp(app: AppId): Promise<{ rows: MemberRow[]; problem: null } | { rows: null; problem: string }> {
  const r = await readTotals(CONNECTIONS[app]!, SQL);
  if (typeof r === "string") return { rows: null, problem: r };
  const rows = memberRows(r);
  return rows ? { rows, problem: null } : { rows: null, problem: "The app's numbers have an unexpected shape." };
}

async function one(app: AppId): Promise<string | null> {
  const { rows, problem } = await readApp(app);
  await restRpc("member_sources_store", { write_key: key(), p_app: app, p_rows: rows ?? [], p_problem: problem });
  return problem;
}

/** Every app, each on its own: one failing never stops the others, and it never throws. */
export async function collectMembers(): Promise<{ read: number; failed: number }> {
  if (!key()) return { read: 0, failed: 0 };
  const done = await Promise.all(MEMBER_APPS.map((a) => one(a.id).catch(() => "store")));
  const failed = done.filter((p) => p && p !== "not_connected" && p !== "not_recorded").length;
  if (failed) console.error(`[marketing] members: ${failed} apps couldn't be read or stored`);
  return { read: done.filter((p) => !p).length, failed };
}
