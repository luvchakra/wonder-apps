import { SheetUpload, StoredSheets } from "@/components/dashboard/connections/client";
import { ConnectionList } from "@/components/dashboard/connections/entries";
import { Card } from "@/components/dashboard/parts";
import { readConnections, type ConnectionsState } from "@/lib/connections/entries";
import type { LogEntry } from "@/lib/connections/schema";
import { readStoredSheets } from "@/lib/connections/store";
import { requireSession } from "@/lib/dashboard/session";

export const dynamic = "force-dynamic";

const PROBLEM: Record<Exclude<ConnectionsState["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Connections isn't available on this deployment", hint: "PROGRESS_WRITE_KEY or CONNECTIONS_KEY_SECRET isn't set, so nothing can be stored safely." },
  not_set_up: { title: "The storage isn't set up yet", hint: "Run supabase/migrations/0011_connections.sql in the WonderApps database, then reload this page." },
  error: { title: "Connections couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};
const ACTION: Record<LogEntry["action"], string> = { view: "viewed", copy: "copied", add: "added", edit: "changed", remove: "removed" };

export default async function ConnectionsPage() {
  await requireSession();
  const [{ state, connections, log, unreadable }, stored] = await Promise.all([readConnections(), readStoredSheets()]);
  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="dash-rise">
        <p className="dash-eyebrow">Connections</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Every platform, app by app.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>
          Open a platform straight from here, with its login beside it. Passwords and keys stay hidden until you ask for one, and every look is recorded.
        </p>
      </header>
      {state === "ok" ? (
        <>
          {unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{unreadable} {unreadable === 1 ? "connection" : "connections"} couldn&apos;t be opened because the encryption key has changed.</p> : null}
          <ConnectionList connections={connections} />
          <SheetUpload />
          {stored.sheets.length ? <StoredSheets sheets={stored.sheets} /> : null}
          <Card title="Activity" hint="Who viewed, copied or changed what. The latest 100.">
            {log.length ? (
              <ul className="grid max-h-80 gap-2 overflow-y-auto text-sm" style={{ color: "var(--d-ink-2)" }}>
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
        </>
      ) : (
        <Card title={PROBLEM[state].title} hint={PROBLEM[state].hint}>{null}</Card>
      )}
    </div>
  );
}
