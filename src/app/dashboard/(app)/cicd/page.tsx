import Link from "next/link";
import { after } from "next/server";
import { Hand } from "lucide-react";
import { KeepFresh } from "@/components/dashboard/releases/client";
import { ChangeLink, Flow } from "@/components/dashboard/releases/Flow";
import { ComingNext, GroupList, RollbackKey, RollbackPanel, TestMark, TestSettingsPanel, Tickets, WhenRead } from "@/components/dashboard/releases/parts";
import { Fold } from "@/components/dashboard/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { zoned } from "@/components/dashboard/releases/time";
import { dashboardConfig } from "@/lib/dashboard/config";
import { appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { day } from "@/lib/plans/items";
import { readPlansOnce } from "@/lib/plans/store";
import { sortTickets, ticketNumber } from "@/lib/plans/tickets";
import { alertWords } from "@/lib/releases/alert-email";
import { keyStates } from "@/lib/releases/hosting";
import { nameOf, groups, APPS, appView, beforeSwitches, besideOpen, broke, changePath, isMoving, isStale, settingsOf, STATES, versionName, waits, type AppId, type ChangeRow, type Settings } from "@/lib/releases/model";
import { watchAll } from "@/lib/releases/service";
import { readReleasesOnce, readSettings } from "@/lib/releases/store";
import { zonedDate } from "@/lib/dashboard/window";

export const dynamic = "force-dynamic";

const ink2 = { color: "var(--d-ink-2)" };
const ink3 = { color: "var(--d-ink-3)" };

/** A change on its way: where it is, what is wrong, and what is asked. */
function Active({ c, settings, timeZone, now }: { c: ChangeRow; settings: Settings; timeZone: string; now: Date }) {
  const at = broke(c);
  const failed = at ? c.stages[at] : undefined;
  const failures = (failed?.suites ?? []).flatMap((s) => s.problems);
  const held = waits(c);
  const asks = held || c.state === "failed";
  return (
    <article aria-label={c.title} className="border-t pt-5 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <h3 className="min-w-0"><ChangeLink c={c}> {c.title}</ChangeLink></h3>
        <p style={ink2}>{held ? STATES.held : STATES[c.state]} · <Tickets ids={c.tickets} /></p>
      </div>
      {asks ? null : <Flow change={c} settings={settings} timeZone={timeZone} />}
      {isStale(c, now) ? <p className="mt-4 text-sm" style={ink2}>Nothing has been heard about this change since {zoned(c.updatedAt, timeZone)}.</p> : null}
      {asks ? (
        <div className="rounded-2xl px-4 py-3.5 text-sm" style={{ background: "var(--d-card-2)", color: "var(--d-ink-2)" }}>
          <p>{alertWords(c).what}</p>
          {failed?.note ? <p className="mt-1.5">{failed.note}</p> : null}
          {failures.length ? <ul className="mt-1.5 list-disc pl-5">{failures.slice(0, 4).map((p, i) => <li key={i}>{p.title}</li>)}</ul> : null}
          {held ? <ul className="mt-1.5 list-disc pl-5">{c.reasons.map((r) => <li key={r.key}>{r.text}</li>)}</ul> : null}
          <Link href={changePath(c)} className="mt-2.5 inline-block font-medium underline underline-offset-2" style={{ color: "#fff" }}>{held ? "Read it and answer" : "Open the details"}</Link>
        </div>
      ) : null}
      {asks ? <div className="mt-4"><Fold title="Stages" value={STATES[c.state]}><Flow change={c} settings={settings} timeZone={timeZone} /></Fold></div> : null}
    </article>
  );
}

export default async function CicdPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  await requireSession();
  const only = appTab((await searchParams).app)?.plan;
  // Opening this page also carries on anything that waits for a signal that never came.
  after(() => watchAll().catch(() => undefined));
  const timeZone = dashboardConfig.timeZone();
  const now = new Date();
  const today = zonedDate(now, timeZone);
  const [read, { plans }, keys, settings] = await Promise.all([readReleasesOnce(), readPlansOnce(), keyStates().catch(() => ({}) as Awaited<ReturnType<typeof keyStates>>), readSettings().catch(() => null)]);
  const all = read.changes;

  return (
    <div className="grid grid-cols-1 gap-6">
      <KeepFresh on={all.some((c) => isMoving(c) || besideOpen(c)) || all.some((c) => c.state === "proposed" && c.stages.checks?.status === "running")} />
      <PageHead title="Releases" />
      <WhenRead read={read}>
        <section aria-label="Apps" className="tree grid grid-cols-1 gap-3">
          {(Object.keys(APPS) as AppId[]).filter((a) => !only || a === only).map((app) => {
            const v = appView(all, app);
            const mode = settingsOf(settings ?? [], app);
            const moving = v.active.filter((c) => c.state !== "proposed" || waits(c));
            const coming = v.active.filter((c) => c.state === "proposed" && !waits(c));
            const asks = moving.some(waits);
            const earlier = groups(all.filter((c) => c.app === app)).slice(0, only ? 30 : 5);
            const plan = plans.businesses.find((b) => b.id === app)?.golive;
            const dates = [["Safe for real users", plan?.safe], ["Starts charging", plan?.charge]].filter((d): d is [string, string] => !!d[1] && d[1] >= today);
            const working = sortTickets(plans.issues.filter((t) => t.app === app && t.status === "doing" && !t.parked && !v.active.some((c) => c.tickets.includes(t.id))));
            const current = beforeSwitches(all, app) ? undefined : mode;
            const state = [v.live ? `${versionName(v.live)} live` : v.connected ? "No version live yet" : "Not on the pipeline yet", ...moving.map((c) => `${nameOf(c) || "A change"}: ${STATES[waits(c) ? "held" : c.state].toLowerCase()}`)].join(" · ");
            return (
              <details key={app} id={app} open={asks || !!only} className="fold tree-app scroll-mt-20">
                <summary className="text-sm">
                  {asks ? <Hand className="size-4 shrink-0" style={{ color: "var(--d-warn)" }} aria-hidden /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold" style={{ color: "#fff" }}>{APPS[app]}</span>
                    <span className="block text-xs" style={ink2}>{state}</span>
                  </span>
                  {settings ? <TestMark settings={current} /> : null}
                </summary>
                <div className="tree-body">
                  {moving.length ? <div className="tree-now grid grid-cols-1 gap-6">{moving.map((c) => <Active key={c.id} c={c} settings={mode} timeZone={timeZone} now={now} />)}</div> : null}
                  {v.connected ? <div className="py-1 empty:hidden"><RollbackPanel app={app} changes={all} last4={keys[app]?.last4} timeZone={timeZone} /></div> : null}
                  {!moving.length ? (
                    <Fold title="Stages" value={v.live ? `Last release, ${zoned(v.live.liveAt ?? v.live.updatedAt, timeZone)}` : "What each change goes through"}>
                      {v.live ? <p className="mb-4 text-sm" style={ink2}><ChangeLink c={v.live}> {v.live.title}</ChangeLink></p> : null}
                      <Flow change={v.live} settings={mode} timeZone={timeZone} />
                    </Fold>
                  ) : null}
                  <Fold title="Tests" value={settings ? undefined : "Couldn't be read"}><TestSettingsPanel app={app} changes={all} settings={settings} timeZone={timeZone} /></Fold>
                  {coming.length ? <Fold title="Coming next" value={coming.length}><ComingNext changes={coming} /></Fold> : null}
                  {dates.length || working.length ? (
                    <Fold title="Planned" value={dates.length ? `${dates[0][0]} ${day(dates[0][1])}` : `${working.length} in progress`}>
                      <ul className="grid grid-cols-1 gap-1.5 text-sm" style={ink2}>
                        {dates.map(([label, d]) => <li key={label}><span className="tabular-nums" style={{ color: "#fff" }}>{day(d)}</span> {label}</li>)}
                        {working.slice(0, 5).map((t) => (
                          <li key={t.id}><Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="tabular-nums underline underline-offset-2" style={{ color: "#fff" }}>{ticketNumber(t.id)}</Link> {t.title}</li>
                        ))}
                        {working.length > 5 ? <li style={ink3}>and {working.length - 5} more in progress</li> : null}
                      </ul>
                    </Fold>
                  ) : null}
                  {earlier.length ? <Fold title="Change requests" value={nameOf(earlier[0].releases[0] ?? earlier[0].carried[0])}><GroupList groups={earlier} timeZone={timeZone} /></Fold> : null}
                  {v.connected ? <RollbackKey app={app} last4={keys[app]?.last4} /> : null}
                </div>
              </details>
            );
          })}
        </section>
      </WhenRead>
    </div>
  );
}
