import type { ReactNode } from "react";
import Link from "next/link";
import { CircleSlash, ShieldCheck, Split } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { ticketNumber } from "@/lib/plans/tickets";
import { APPS, appView, beforeSwitches, changeNumber, changePath, DEFAULTS, nameOf, resultText, rollbackTargets, serving, settingsOf, STATES, testMode, undoneBy, versionName, type AppId, type ChangeRow, type Group, type Settings } from "@/lib/releases/model";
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
          <li key={g.id} className="grid grid-cols-1 gap-x-4 gap-y-0.5 border-t py-3 text-sm first:border-t-0 md:grid-cols-[minmax(0,1fr)_150px_170px]" style={{ borderColor: "var(--d-line)", color: "var(--d-ink-2)" }}>
            <div className="min-w-0">
              <Link href={`/dashboard/tickets/changes/${g.id}`} style={{ color: "#fff" }}><span className="font-medium tabular-nums underline underline-offset-2">{changeNumber(g.id)}</span> {l[0].title}{l.length > 1 ? ` and ${l.length - 1} more` : ""}</Link>
              <p className="text-xs" style={{ color: "var(--d-ink-3)" }}>{showApp ? `${APPS[g.app]} · ` : ""}<Tickets ids={[...new Set(l.flatMap((c) => c.tickets))]} /></p>
            </div>
            <p>{g.state}</p>
            <p>{zoned(g.at, timeZone)}<span className="block text-xs" style={{ color: "var(--d-ink-3)" }}>{[g.releases.length ? `${g.releases.length} ${g.releases.length === 1 ? "release" : "releases"}` : "Not released", versionsOf(g.releases), back && `${back} rolled back`].filter(Boolean).join(", ")}</span></p>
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
              <span className="block text-xs">{STATES[c.state]}, {zoned(c.liveAt ?? c.updatedAt, timeZone)}{c.tickets.length ? ` · ${c.tickets.map(ticketNumber).join(", ")}` : ""}{lastResult(c) ? ` · ${lastResult(c)}` : ""}{c.id === open ? " · Shown below" : ""}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Open pull requests. They join the day's change request once they are accepted. */
export function ComingNext({ changes, timeZone, showApp = false }: { changes: ChangeRow[]; timeZone: string; showApp?: boolean }) {
  if (!changes.length) return null;
  return (
    <section className="border-t pt-4 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
      <h3 className="mb-2 text-sm font-semibold" style={{ color: "#fff" }}>Coming next</h3>
      <ul className="grid grid-cols-1 gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}>
        {changes.map((c) => {
          const s = c.stages.checks?.status;
          return (
            <li key={c.id}>
              <ChangeLink c={c} />
              <span className="block text-xs">{showApp ? `${APPS[c.app]} · ` : ""}{c.mergedAt ? "Accepted, its release is about to start" : s === "failed" ? "A check failed. Claude fixes it; nothing is needed from you" : s === "running" ? "Being checked" : "Checked, not accepted yet"} · <Tickets ids={c.tickets} /> · {zoned(c.updatedAt, timeZone)}</span>
            </li>
          );
        })}
      </ul>
    </section>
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
          const next = v.active.find((c) => c.state !== "proposed");
          const coming = v.active.filter((c) => c.state === "proposed").length;
          return (
            <li key={app} className="border-t" style={{ borderColor: "var(--d-line)" }}>
              <a href={`#${app}`} className="flex min-h-11 items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium" style={{ color: "#fff" }}>{APPS[app]}</span>
                  <span className="block text-xs" style={{ color: "var(--d-ink-2)" }}>{[v.live ? `${versionName(v.live)} live` : v.connected ? "No version live yet" : "Not on the pipeline yet", next ? `${nameOf(next)}: ${STATES[next.state].toLowerCase()}` : "", coming ? `${coming} coming next` : ""].filter(Boolean).join(" · ")}</span>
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
