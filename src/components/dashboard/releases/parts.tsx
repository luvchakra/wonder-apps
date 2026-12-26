import type { ReactNode } from "react";
import Link from "next/link";
import { CircleSlash, ShieldCheck, Split } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { ticketNumber } from "@/lib/plans/tickets";
import { APPS, beforeSwitches, changeNumber, changePath, DEFAULTS, rollbackTargets, serving, settingsOf, STATES, testMode, undoneBy, versionName, waits, type AppId, type ChangeRow, type Group, type Settings } from "@/lib/releases/model";
import type { ReleasesState, Setting } from "@/lib/releases/store";
import { KeyForm, RollBack, TestSettings } from "./client";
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

/** "v3 to v7", "v3", or nothing when no version went live. */
const versionsOf = (l: ChangeRow[]) => {
  const n = [...new Set(l.filter((c) => c.kind === "change").flatMap((c) => c.release ?? []))].sort((a, b) => a - b);
  return n.length > 1 ? `v${n[0]} to v${n.at(-1)}` : n.length ? `v${n[0]}` : "";
};

/** Change requests, one line each however many releases they hold. */
export function GroupList({ groups, timeZone, showApp = false }: { groups: Group[]; timeZone: string; showApp?: boolean }) {
  return (
    <ul>
      {groups.map((g) => {
        const l = g.releases.length ? g.releases : g.carried;
        const back = g.releases.filter((c) => c.kind === "rollback").length;
        return (
          <li key={g.id} className="grid grid-cols-1 gap-x-4 gap-y-0.5 border-t py-3 text-sm first:border-t-0 " style={{ borderColor: "var(--d-line)", color: "var(--d-ink-2)" }}>
            <div className="min-w-0">
              <Link href={`/dashboard/tickets/changes/${g.id}`} style={{ color: "#fff" }}><span className="font-medium tabular-nums underline underline-offset-2">{changeNumber(g.id)}</span> {l[0].title}{l.length > 1 ? ` and ${l.length - 1} more` : ""}</Link>
              <p className="text-xs" style={{ color: "var(--d-ink-2)" }}>{[showApp && APPS[g.app], g.state, versionsOf(g.releases), back && `${back} rolled back`, zoned(g.at, timeZone)].filter(Boolean).join(" · ")}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The releases in one change request, the one being looked at marked. */
export function ReleaseList({ releases, open, timeZone }: { releases: ChangeRow[]; open: number; timeZone: string }) {
  return (
    <ul>
      {releases.map((c) => (
        <li key={c.id} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
          <Link href={changePath(c)} scroll={false} aria-current={c.id === open ? "true" : undefined} className="grid min-h-11 grid-cols-[44px_1fr] gap-x-3 py-3 text-sm" style={{ color: "var(--d-ink-2)" }}>
            <span className="font-medium tabular-nums" style={{ color: "#fff" }}>{versionName(c) || "–"}</span>
            <span className="min-w-0">
              <span className={c.id === open ? "" : "underline underline-offset-2"} style={{ color: "#fff" }}>{c.title}</span>
              <span className="block text-xs">{STATES[c.state]}, {zoned(c.liveAt ?? c.updatedAt, timeZone)}{c.id === open ? " · Shown below" : ""}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Open pull requests. They join the day's change request once they are accepted. */
export function ComingNext({ changes, showApp = false }: { changes: ChangeRow[]; showApp?: boolean }) {
  if (!changes.length) return null;
  return (
      <ul className="grid grid-cols-1 gap-3 text-sm" style={{ color: "var(--d-ink-2)" }}>
        {changes.map((c) => {
          const s = c.stages.checks?.status;
          return (
            <li key={c.id}>
              <ChangeLink c={c} />
              <span className="block text-xs">{showApp ? `${APPS[c.app]} · ` : ""}{waits(c) ? "Needs your answer" : c.decision?.answer === "rejected" ? "You said no" : c.unbuilt ? "Merged, goes out with the next release" : c.mergedAt ? "About to be released" : s === "failed" ? "A check failed, Claude is on it" : s === "running" ? "Being checked" : "Checked"}{c.tickets.length ? <> · <Tickets ids={c.tickets} /></> : null}</span>
            </li>
          );
        })}
      </ul>
  );
}

const MODE = {
  off: { word: "Tests off", Icon: CircleSlash },
  beside: { word: "Tests alongside", Icon: Split },
  required: { word: "Tests required", Icon: ShieldCheck },
} as const;
/** How an app's tests stand to its releases, as a mark and two words. */
export function TestMark({ settings }: { settings?: Settings }) {
  const mode = testMode(settings);
  const Icon = MODE[mode].Icon;
  return <span className="inline-flex shrink-0 items-center gap-1.5 text-xs" style={{ color: "var(--d-ink-2)" }}><Icon className="size-3.5" aria-hidden />{MODE[mode].word}</span>;
}

/** One line that opens. `value` says in a few words what is inside. */
export function Fold({ title, value, open, children }: { title: string; value?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="fold border-t" style={{ borderColor: "var(--d-line)" }}>
      <summary className="text-sm">
        <span className="shrink-0 font-medium" style={{ color: "#fff" }}>{title}</span>
        <span className="min-w-0 flex-1 text-right text-xs" style={{ color: "var(--d-ink-3)" }}>{value}</span>
      </summary>
      <div className="pb-4 pt-1">{children}</div>
    </details>
  );
}

const SWITCHES = { tests: "Automatic tests", holds: "Tests can stop a release", live: "Live site check" } as const;
/** The app's switches, with who changed them and when. `settings` is null when they couldn't be read. */
export function TestSettingsPanel({ app, changes, settings, timeZone }: { app: AppId; changes: ChangeRow[]; settings: Setting[] | null; timeZone: string }) {
  if (!settings) return <p className="text-sm" style={{ color: "var(--d-ink-3)" }}>The switches couldn&apos;t be read. Releases follow their last known positions. Reload in a minute.</p>;
  const mine = settings.filter((s) => s.app === app);
  const lines = mine.map((s, i) => {
    const before = mine[i + 1] ?? DEFAULTS;
    const what = (Object.keys(SWITCHES) as (keyof Settings)[]).filter((k) => s[k] !== before[k]).map((k) => `${SWITCHES[k]} switched ${s[k] ? "on" : "off"}`);
    return `${what.join(", ") || "Saved without a change"} by ${s.changed_by}, ${zoned(s.changed_at, timeZone)}.`;
  });
  const note = beforeSwitches(changes, app) ? <p className="mb-3 text-sm" style={{ color: "var(--d-ink-2)" }}>These apply once this app has the new pipeline files. Until then its releases run their tests first.</p> : null;
  return <>{note}<TestSettings app={app} now={settingsOf(settings, app)} shortSet={changes.find((c) => c.app === app && c.shortSet !== undefined)?.shortSet ?? false} changed={lines[0] ?? "Never changed."} history={lines} /></>;
}

/** The Roll back button for one app. Nothing until it has a key and an earlier version. */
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
  if (!targets.length || !last4) return null;
  return <RollBack key={now.id} app={app} appName={APPS[app]} now={versionName(now)} targets={targets} />;
}

/** The hosting key behind the Roll back button. */
export function RollbackKey({ app, last4 }: { app: AppId; last4?: string }) {
  return <Fold title="Rollback key" value={last4 ? `Saved, ends in ${last4}` : "Not set up"}><KeyForm app={app} appName={APPS[app]} last4={last4} /></Fold>;
}
