import Link from "next/link";
import { after } from "next/server";
import { Hand } from "lucide-react";
import { Card, Empty } from "@/components/dashboard/parts";
import { KeepFresh } from "@/components/dashboard/releases/client";
import { ChangeLink, Flow } from "@/components/dashboard/releases/Flow";
import { AppIndex, ComingNext, GroupList, RollbackPanel, TestModeLabel, TestSettingsPanel, Tickets, WhenRead } from "@/components/dashboard/releases/parts";
import { zoned } from "@/components/dashboard/releases/time";
import { dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { day } from "@/lib/plans/items";
import { readPlansOnce } from "@/lib/plans/store";
import { sortTickets, ticketNumber } from "@/lib/plans/tickets";
import { alertWords } from "@/lib/releases/alert-email";
import { keyStates } from "@/lib/releases/hosting";
import { nameOf, groups, APPS, appView, beforeSwitches, besideOpen, broke, changePath, isMoving, isStale, needAnswer, problems, settingsOf, STAGE, STATES, versionName, type AppId, type ChangeRow, type Settings } from "@/lib/releases/model";
import { watchAll } from "@/lib/releases/service";
import { readReleasesOnce, readSettings } from "@/lib/releases/store";
import { zonedDate } from "@/lib/dashboard/window";

export const dynamic = "force-dynamic";

const ink2 = { color: "var(--d-ink-2)" };
const ink3 = { color: "var(--d-ink-3)" };

function Count({ n, label }: { n: number; label: string }) {
  return (
    <div className="dash-card px-4 py-3">
      <p className="text-2xl font-semibold tabular-nums" style={{ color: "#fff" }}>{n}</p>
      <p className="text-xs" style={ink3}>{label}</p>
    </div>
  );
}

/** A change on its way: where it is, what is wrong, and what is asked. */
function Active({ c, settings, timeZone, now }: { c: ChangeRow; settings: Settings; timeZone: string; now: Date }) {
  const at = broke(c);
  const failed = at ? c.stages[at] : undefined;
  const failures = (failed?.suites ?? []).flatMap((s) => s.problems);
  const asks = c.state === "held" || c.state === "failed";
  return (
    <article aria-label={c.title} className="border-t pt-5 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <h3 className="min-w-0"><ChangeLink c={c}> {c.title}</ChangeLink></h3>
        <p style={ink2}>{STATES[c.state]} · <Tickets ids={c.tickets} /></p>
      </div>
      <Flow change={c} settings={settings} timeZone={timeZone} />
      {isStale(c, now) ? <p className="mt-4 text-sm" style={ink2}>Nothing has been heard about this change since {zoned(c.updatedAt, timeZone)}.</p> : null}
      {asks ? (
        <div className="mt-5 rounded-2xl px-4 py-3.5 text-sm" style={{ background: "var(--d-card-2)", color: "var(--d-ink-2)" }}>
          <p>{alertWords(c).what}</p>
          {failed?.note ? <p className="mt-1.5">{failed.note}</p> : null}
          {failures.length ? <ul className="mt-1.5 list-disc pl-5">{failures.slice(0, 4).map((p, i) => <li key={i}>{p.title}</li>)}</ul> : null}
          {c.state === "held" ? <ul className="mt-1.5 list-disc pl-5">{c.reasons.map((r) => <li key={r.key}>{r.text}</li>)}</ul> : null}
          <Link href={changePath(c)} className="mt-2.5 inline-block font-medium underline underline-offset-2" style={{ color: "#fff" }}>{c.state === "held" ? "Read what to test, then answer" : "Open the full details"}</Link>
        </div>
      ) : null}
    </article>
  );
}

export default async function CicdPage() {
  await requireSession();
  // Opening this page also carries on anything that waits for a signal that never came.
  after(() => watchAll().catch(() => undefined));
  const timeZone = dashboardConfig.timeZone();
  const now = new Date();
  const today = zonedDate(now, timeZone);
  const [read, { plans }, keys, settings] = await Promise.all([readReleasesOnce(), readPlansOnce(), keyStates().catch(() => ({}) as Awaited<ReturnType<typeof keyStates>>), readSettings().catch(() => null)]);
  const all = read.changes;
  const waiting = needAnswer(all);
  const month = today.slice(0, 7);

  return (
    <div className="grid grid-cols-1 gap-6">
      <KeepFresh on={all.some((c) => isMoving(c) || besideOpen(c)) || all.some((c) => c.state === "proposed" && c.stages.checks?.status === "running")} />
      <header className="dash-rise">
        <p className="dash-eyebrow">Releases</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">CI/CD.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={ink2}>Every change on its way to each app&apos;s live site: the stage it is at, what stopped it, and what needs you.</p>
      </header>
      <WhenRead read={read}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Count n={waiting.length} label="Need your answer" />
          <Count n={problems(all).length} label="Stopped by a problem" />
          <Count n={all.filter((c) => isMoving(c) || c.state === "proposed").length} label="On their way" />
          <Count n={all.filter((c) => c.liveAt && zonedDate(new Date(c.liveAt), timeZone).startsWith(month)).length} label="Went live this month" />
        </div>

        {waiting.length ? (
          <Card title="Needs you">
            <ul className="grid grid-cols-1 gap-3">
              {waiting.map((c) => (
                <li key={c.id} className="flex items-start gap-3 text-sm" style={ink2}>
                  <Hand className="mt-0.5 size-4 shrink-0" style={{ color: "var(--d-warn)" }} aria-hidden />
                  <span className="min-w-0"><ChangeLink c={c}> {c.title}</ChangeLink><span className="block">{APPS[c.app]} · <Tickets ids={c.tickets} /></span></span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card title="Apps" hint="Tap one to go to its section."><AppIndex changes={all} settings={settings} /></Card>

        {(Object.keys(APPS) as AppId[]).map((app) => {
          const v = appView(all, app);
          const earlier = groups(all.filter((c) => c.app === app)).slice(0, 5);
          const mode = settingsOf(settings ?? [], app);
          const plan = plans.businesses.find((b) => b.id === app)?.golive;
          const dates = [["Safe for real users", plan?.safe], ["Starts charging", plan?.charge]].filter((d): d is [string, string] => !!d[1] && d[1] >= today);
          const working = sortTickets(plans.issues.filter((t) => t.app === app && t.status === "doing" && !t.parked && !v.active.some((c) => c.tickets.includes(t.id))));
          return (
            <Card key={app} id={app} className="scroll-mt-20" title={APPS[app]} hint={v.live ? `Live now: ${versionName(v.live)} (${nameOf(v.live)}), since ${zoned(v.live.liveAt ?? v.live.updatedAt, timeZone)}` : undefined}>
              <div className="grid grid-cols-1 gap-6">
                {settings ? <TestModeLabel settings={beforeSwitches(all, app) ? undefined : mode} /> : null}
                {!v.connected ? (
                  <div>
                    <p className="mb-5 text-sm" style={ink2}>Not on the pipeline yet. Once it joins, its changes will go through these stages.</p>
                    <Flow settings={mode} timeZone={timeZone} />
                  </div>
                ) : v.active.some((c) => c.state !== "proposed") ? (
                  v.active.filter((c) => c.state !== "proposed").map((c) => <Active key={c.id} c={c} settings={mode} timeZone={timeZone} now={now} />)
                ) : v.live ? (
                  <div>
                    <p className="mb-4 text-sm" style={ink2}>Nothing on its way. The last change to go live: <ChangeLink c={v.live}> {v.live.title}</ChangeLink></p>
                    <Flow change={v.live} timeZone={timeZone} />
                  </div>
                ) : <Empty>Nothing on its way.</Empty>}

                <ComingNext changes={v.active.filter((c) => c.state === "proposed")} timeZone={timeZone} />

                <section className="border-t pt-4" style={{ borderColor: "var(--d-line)" }}>
                  <h3 className="mb-1 text-sm font-semibold" style={{ color: "#fff" }}>Tests</h3>
                  <TestSettingsPanel app={app} changes={all} settings={settings} timeZone={timeZone} />
                </section>

                {v.connected ? (
                  <section className="border-t pt-4" style={{ borderColor: "var(--d-line)" }}>
                    <h3 className="mb-2.5 text-sm font-semibold" style={{ color: "#fff" }}>Rollback</h3>
                    <RollbackPanel app={app} changes={all} last4={keys[app]?.last4} timeZone={timeZone} />
                  </section>
                ) : null}

                <section className="border-t pt-4" style={{ borderColor: "var(--d-line)" }}>
                  <h3 className="mb-2 text-sm font-semibold" style={{ color: "#fff" }}>Planned next</h3>
                  {dates.length || working.length ? (
                    <ul className="grid grid-cols-1 gap-1.5 text-sm" style={ink2}>
                      {dates.map(([label, d]) => <li key={label}><span className="tabular-nums" style={{ color: "#fff" }}>{day(d)}</span> {label}</li>)}
                      {working.slice(0, 5).map((t) => (
                        <li key={t.id}><Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="tabular-nums underline underline-offset-2" style={{ color: "#fff" }}>{ticketNumber(t.id)}</Link> {t.title}</li>
                      ))}
                      {working.length > 5 ? <li style={ink3}>and {working.length - 5} more in progress</li> : null}
                    </ul>
                  ) : <p className="text-sm" style={ink3}>No date set and no ticket in progress.</p>}
                </section>

                {earlier.length ? (
                  <details className="border-t pt-4 text-sm" style={{ borderColor: "var(--d-line)" }}>
                    <summary className="cursor-pointer font-semibold" style={{ color: "#fff" }}>Change requests, one a day</summary>
                    <div className="mt-2"><GroupList groups={earlier} timeZone={timeZone} /></div>
                  </details>
                ) : null}
              </div>
            </Card>
          );
        })}
        <Card title="What each stage does">
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            {Object.values(STAGE).map((s) => <div key={s.label}><dt className="font-medium" style={{ color: "#fff" }}>{s.label}</dt><dd style={ink2}>{s.what}</dd></div>)}
          </dl>
        </Card>
      </WhenRead>
    </div>
  );
}
