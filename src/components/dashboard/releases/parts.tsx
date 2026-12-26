import type { ReactNode } from "react";
import Link from "next/link";
import { CircleSlash, ShieldCheck, Split } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { ticketNumber } from "@/lib/plans/tickets";
import { APPS, appView, beforeSwitches, changeNumber, DEFAULTS, resultText, rollbackTargets, serving, settingsOf, STATES, testMode, undoneBy, versionName, type AppId, type ChangeRow, type Settings } from "@/lib/releases/model";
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

const MODE = {
  off: { word: "Tests are off", Icon: CircleSlash },
  beside: { word: "Tests run alongside, and don't stop a release", Icon: Split },
  required: { word: "Tests must pass before going live", Icon: ShieldCheck },
} as const;
const SHORT = { off: "Tests off", beside: "Tests alongside", required: "Tests required" } as const;
/** Every app on one screen: what is live, where its next change is, how its tests stand. Each opens its section. */
export function AppIndex({ changes, settings }: { changes: ChangeRow[]; settings: Setting[] | null }) {
  return (
    <nav aria-label="Apps">
      <ul className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8">
        {(Object.keys(APPS) as AppId[]).map((app) => {
          const v = appView(changes, app);
          const mode = settings ? testMode(beforeSwitches(changes, app) ? undefined : settingsOf(settings, app)) : null;
          const Icon = mode ? MODE[mode].Icon : null;
          const next = v.active[0];
          return (
            <li key={app} className="border-t" style={{ borderColor: "var(--d-line)" }}>
              <a href={`#${app}`} className="flex min-h-11 items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium" style={{ color: "#fff" }}>{APPS[app]}</span>
                  <span className="block text-xs" style={{ color: "var(--d-ink-2)" }}>{[v.live ? `${versionName(v.live)} live` : v.connected ? "No version live yet" : "Not on the pipeline yet", next ? `${changeNumber(next.id)}: ${STATES[next.state].toLowerCase()}` : ""].filter(Boolean).join(" · ")}</span>
                </span>
                {mode && Icon ? <span className="inline-flex shrink-0 items-center gap-1.5 text-xs" style={{ color: "var(--d-ink-2)" }}><Icon className="size-3.5" aria-hidden />{SHORT[mode]}</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** How the app's tests stand to its releases now, in words and a mark. */
export function TestModeLabel({ settings }: { settings?: Settings }) {
  const mode = testMode(settings);
  const { word, Icon } = MODE[mode];
  return <p className="inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-sm" style={{ color: "#fff", borderColor: "rgba(255,255,255,0.3)", borderStyle: mode === "required" ? "solid" : "dashed" }}><Icon className="size-4 shrink-0" aria-hidden />{word}</p>;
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
  const note = beforeSwitches(changes, app) ? <p className="mb-3 text-sm" style={{ color: "var(--d-ink-2)" }}>Its last release still ran its tests first. These switches apply as soon as its pipeline has the new version.</p> : null;
  return <>{note}<TestSettings app={app} now={settingsOf(settings, app)} shortSet={changes.find((c) => c.app === app && c.shortSet !== undefined)?.shortSet ?? false} changed={lines[0] ?? "Never changed."} history={lines} /></>;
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
