import type { ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/dashboard/parts";
import { ticketNumber } from "@/lib/plans/tickets";
import { APPS, changeNumber, resultText, rollbackTargets, serving, STATES, undoneBy, versionName, type AppId, type ChangeRow } from "@/lib/releases/model";
import type { ReleasesState, Setting } from "@/lib/releases/store";
import { BrowserTests, KeyForm, RollBack } from "./client";
import { ChangeLink } from "./Flow";
import { zoned } from "./time";

const PROBLEM: Record<Exclude<ReleasesState["state"], "ok">, { title: string; hint: string }> = {
  not_set_up: { title: "Change requests aren't set up yet", hint: "Run supabase/migrations/0015_releases.sql in the WonderApps database, then reload this page." },
  no_key: { title: "Change requests aren't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  error: { title: "The change requests couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

/** The page's content, or why there is nothing to show. */
export function WhenRead({ read, children }: { read: ReleasesState; children: ReactNode }) {
  if (read.state !== "ok") return <Card {...PROBLEM[read.state]}>{null}</Card>;
  return (
    <>
      {read.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{read.unreadable} {read.unreadable === 1 ? "change request" : "change requests"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {children}
    </>
  );
}

export function Tickets({ ids }: { ids: string[] }) {
  if (!ids.length) return <span style={{ color: "var(--d-ink-3)" }}>No ticket</span>;
  return ids.map((t, i) => (
    <span key={t}>
      {i ? ", " : ""}
      <Link href={`/dashboard/tickets/${ticketNumber(t)}`} className="tabular-nums underline underline-offset-2" style={{ color: "#fff" }}>{ticketNumber(t)}</Link>
    </span>
  ));
}

const lastResult = (c: ChangeRow) => resultText((["live", "candidate", "test", "checks"] as const).flatMap((s) => c.stages[s]?.suites ?? []));

/** Change requests as a table that turns into stacked rows on a phone. */
export function ChangeTable({ changes, timeZone, showApp = false }: { changes: ChangeRow[]; timeZone: string; showApp?: boolean }) {
  return (
    <ul>
      {changes.map((c) => (
        <li key={c.id} className="grid grid-cols-1 gap-x-4 gap-y-0.5 border-t py-3 text-sm first:border-t-0 md:grid-cols-[minmax(0,1fr)_150px_170px]" style={{ borderColor: "var(--d-line)", color: "var(--d-ink-2)" }}>
          <div className="min-w-0">
            <ChangeLink id={c.id}> {c.title}</ChangeLink>
            <p className="text-xs" style={{ color: "var(--d-ink-3)" }}>{showApp ? `${APPS[c.app]} · ` : ""}<Tickets ids={c.tickets} /></p>
          </div>
          <p>{STATES[c.state]}{versionName(c) ? ` · ${versionName(c)}` : ""}{c.replacedBy ? <span className="block text-xs" style={{ color: "var(--d-ink-3)" }}>by {changeNumber(c.replacedBy)}</span> : null}</p>
          <p>{zoned(c.liveAt ?? c.updatedAt, timeZone)}<span className="block text-xs" style={{ color: "var(--d-ink-3)" }}>{lastResult(c)}</span></p>
        </li>
      ))}
    </ul>
  );
}

/** The app's switch, with who changed it and when. `settings` is null when it couldn't be read. */
export function BrowserTestsPanel({ app, changes, settings, timeZone }: { app: AppId; changes: ChangeRow[]; settings: Setting[] | null; timeZone: string }) {
  if (!settings) return <p className="text-sm" style={{ color: "var(--d-ink-3)" }}>This switch couldn&apos;t be read. Releases follow its last known position. Reload in a minute.</p>;
  const mine = settings.filter((s) => s.app === app);
  const lines = mine.map((s) => `Switched ${s.browser_tests ? "on" : "off"} by ${s.changed_by}, ${zoned(s.changed_at, timeZone)}`);
  return <BrowserTests app={app} on={mine[0]?.browser_tests ?? false} shortSet={changes.find((c) => c.app === app && c.shortSet !== undefined)?.shortSet ?? false} changed={lines[0] ?? "Off from the start. Never changed."} history={lines} />;
}

/** What browser tests that ran beside a release said. */
export function LateResult({ c }: { c: ChangeRow }) {
  if (!c.late) return null;
  const word = { running: "running now", passed: "passed", failed: "failed", waiting: "waiting" }[c.late.status];
  return <p className="mt-4 text-sm" style={{ color: "var(--d-ink-2)" }}>Browser tests beside the release: {word}{c.late.suites?.length ? ` (${resultText(c.late.suites)})` : ""}. {c.late.status === "failed" ? <ChangeLink id={c.id}> has the details.</ChangeLink> : null}</p>;
}

/** The rollback control for one app, or how to set it up. Nothing until the app has two versions to choose between. */
export function RollbackPanel({ app, changes, last4, timeZone }: { app: AppId; changes: ChangeRow[]; last4?: string; timeZone: string }) {
  const now = serving(changes, app);
  if (!now) return null;
  const targets = rollbackTargets(changes, app).map((t) => ({
    id: t.id,
    version: versionName(t),
    title: t.title,
    when: zoned(t.liveAt ?? t.updatedAt, timeZone),
    risky: undoneBy(changes, t).filter((c) => c.data === "breaking").map(versionName).filter(Boolean),
  }));
  return (
    <div className="flex flex-col items-start gap-3">
      {!targets.length ? <p className="text-sm" style={{ color: "var(--d-ink-3)" }}>There is no earlier version to roll back to yet.</p> : last4 ? <RollBack key={now.id} app={app} appName={APPS[app]} now={versionName(now)} targets={targets} /> : null}
      <KeyForm app={app} appName={APPS[app]} last4={last4} />
    </div>
  );
}
