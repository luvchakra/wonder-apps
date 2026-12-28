import type { Metadata } from "next";
import Link from "next/link";
import { SheetUpload, StoredSheets } from "@/components/dashboard/connections/client";
import { ConnectionList } from "@/components/dashboard/connections/entries";
import { Card } from "@/components/dashboard/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { readConnections, type ConnectionsState } from "@/lib/connections/entries";
import type { LogEntry } from "@/lib/connections/schema";
import { readStoredSheets } from "@/lib/connections/store";
import { appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";

export const metadata: Metadata = { title: "Connections" };
export const dynamic = "force-dynamic";

const PROBLEM: Record<Exclude<ConnectionsState["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Connections isn't available on this deployment", hint: "PROGRESS_WRITE_KEY or CONNECTIONS_KEY_SECRET isn't set, so nothing can be stored safely." },
  not_set_up: { title: "The storage isn't set up yet", hint: "Run supabase/migrations/0012_connections.sql in the WonderApps database, then reload this page." },
  error: { title: "Connections couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};
const ACTION: Record<LogEntry["action"], string> = { view: "viewed", copy: "copied", add: "added", edit: "changed", remove: "removed" };

const VIEWS = [["", "Platforms"], ["sheet", "Spreadsheet"], ["activity", "Activity"]] as const;

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[]; app?: string | string[] }> }) {
  await requireSession();
  const q = await searchParams;
  const asked = q.view;
  const tab = appTab(q.app);
  const view = asked === "sheet" || asked === "activity" ? asked : "";
  const [{ state, connections, log, unreadable }, stored] = await Promise.all([readConnections(), readStoredSheets()]);
  return (
    <div className="grid grid-cols-1 gap-6">
      <div>
        <PageHead title="Connections" />
        {state === "ok" && !tab ? (
          <nav aria-label="Connections" className="mt-3 flex gap-6 border-b text-sm" style={{ borderColor: "var(--d-line)" }}>
            {VIEWS.map(([v, label]) => (
              <Link key={v} href={v ? `/dashboard/connections?view=${v}` : "/dashboard/connections"} aria-current={view === v ? "page" : undefined} className="-mb-px flex min-h-11 items-center border-b-2" style={view === v ? { color: "#fff", borderColor: "#fff" } : { color: "var(--d-ink-2)", borderColor: "transparent" }}>
                {label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>
      {state !== "ok" ? (
        <Card title={PROBLEM[state].title} hint={PROBLEM[state].hint}>{null}</Card>
      ) : view === "" ? (
        <>
          {unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{unreadable} {unreadable === 1 ? "connection" : "connections"} couldn&apos;t be opened because the encryption key has changed.</p> : null}
          <ConnectionList key={tab?.key} connections={connections} only={tab?.connections} />
        </>
      ) : view === "sheet" ? (
        <>
          <SheetUpload />
          {stored.sheets.length ? <StoredSheets sheets={stored.sheets} /> : null}
        </>
      ) : (
          <Card title="Activity" hint="Who viewed, copied or changed what. The latest 100.">
            {log.length ? (
              <ul className="grid gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}>
                {log.map((l, i) => (
                  <li key={i} className="break-words">
                    {l.actor} <span style={{ color: "#fff" }}>{ACTION[l.action]}</span> {[l.app, l.platform, l.label].filter(Boolean).join(" · ")}, {new Date(l.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm" style={{ color: "var(--d-ink-3)" }}>Nothing yet.</p>
            )}
          </Card>
      )}
    </div>
  );
}
