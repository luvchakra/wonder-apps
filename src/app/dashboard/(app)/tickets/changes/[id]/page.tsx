import { Card, Empty } from "@/components/dashboard/parts";
import { PlanTabs } from "@/components/dashboard/plans/client";
import { AnswerForm, KeepFresh } from "@/components/dashboard/releases/client";
import { Flow } from "@/components/dashboard/releases/Flow";
import { Fold, ReleaseList, RollbackPanel, Tickets } from "@/components/dashboard/releases/parts";
import { zoned } from "@/components/dashboard/releases/time";
import { dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { ticketNumber } from "@/lib/plans/tickets";
import { alertWords, besideWords } from "@/lib/releases/alert-email";
import { APPS, besideFailed, besideOpen, groups, isMoving, nameOf, resultText, STAGE, STAGES, serving, STATES, testMode, testsHold, versionName, type ChangeRow, type Stage } from "@/lib/releases/model";
import { keyStates } from "@/lib/releases/hosting";
import { readChange, readReleasesOnce } from "@/lib/releases/store";

export const dynamic = "force-dynamic";

const ink2 = { color: "var(--d-ink-2)" };
const ink3 = { color: "var(--d-ink-3)" };
const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: "#fff" }}>{children}</a>;

function LateTodo({ c }: { c: ChangeRow }) {
  const { what, steps } = besideWords(c);
  return (
    <Card title="Live, but a test failed">
      <p className="text-sm" style={ink2}>{what}</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm" style={ink2}>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {c.liveUrl ? <p className="mt-4 text-sm"><Out href={c.liveUrl}>Open the live site</Out></p> : null}
    </Card>
  );
}

function Todo({ c }: { c: ChangeRow }) {
  const { what, steps } = alertWords(c);
  const held = c.state === "held";
  return (
    <Card title={held ? "Your answer is needed" : "What happened"}>
      <p className="text-sm" style={ink2}>{what}</p>
      {held ? <><h4 className="mt-4 text-sm font-semibold" style={{ color: "#fff" }}>Why it needs you</h4><ul className="mt-1.5 list-disc pl-5 text-sm" style={ink2}>{c.reasons.map((r) => <li key={r.key}>{r.text}</li>)}</ul></> : null}
      <h4 className="mt-4 text-sm font-semibold" style={{ color: "#fff" }}>What to do</h4>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm" style={ink2}>{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {held && c.candidate ? <Out href={c.candidate}>Open the new version</Out> : null}
        {c.liveUrl ? <Out href={c.liveUrl}>Open the live site</Out> : null}
        {!held && c.rollback && c.stages.live?.status === "failed" ? <Out href={c.rollback}>Earlier versions</Out> : null}
      </p>
      {held ? <AnswerForm id={c.id} /> : null}
    </Card>
  );
}

function Evidence({ c, timeZone }: { c: ChangeRow; timeZone: string }) {
  const all: [string, Stage | undefined][] = [...STAGES.map((id): [string, Stage | undefined] => [STAGE[id].label, c.stages[id]]), ["Automatic tests, alongside the release", c.late]];
  return (
    <ul>
      {all.map(([label, s]) => {
        if (!s) return null;
        return (
          <li key={label} className="border-t py-3.5 text-sm first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)", ...ink2 }}>
            <p><span className="font-semibold" style={{ color: "#fff" }}>{label}</span> <span style={ink3}>{zoned(s.ended ?? s.at, timeZone)}</span></p>
            {s.status === "running" ? <p className="mt-1">Running now.</p> : s.status === "waiting" && s !== c.stages.golive ? <p className="mt-1">Waiting to start.</p> : null}
            {s.note ? <p className="mt-1">{s.note}</p> : null}
            {s.suites?.map((x) => (
              <div key={x.name} className="mt-1">
                <p>{x.name}: {resultText([x])}{x.seconds ? <span style={ink3}> in {x.seconds < 90 ? `${Math.round(x.seconds)} s` : `${Math.round(x.seconds / 60)} min`}</span> : null}</p>
                {x.problems.length ? <ul className="mt-1 list-disc pl-5">{x.problems.map((p, i) => <li key={i}>{p.title}{p.error ? <span className="block whitespace-pre-wrap break-words font-mono text-xs" style={ink3}>{p.error}</span> : null}</li>)}</ul> : null}
              </div>
            ))}
            {s.run || s.site ? <p className="mt-1.5 flex flex-wrap gap-x-5">{s.run ? <Out href={s.run}>Full test run</Out> : null}{s.site ? <Out href={s.site}>Where it was tested</Out> : null}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

export default async function ChangePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ release?: string | string[] }> }) {
  await requireSession();
  const { id } = await params;
  const { release } = await searchParams;
  const { changes } = await readReleasesOnce();
  const group = groups(changes).find((g) => String(g.id) === id);
  // The number of a change request, or of one release in it (older links). A number alone opens its newest release.
  const wanted = typeof release === "string" ? release : group ? String((group.releases[0] ?? group.carried[0]).id) : id;
  const timeZone = dashboardConfig.timeZone();
  let c: ChangeRow | null = null;
  let unread = !process.env.PROGRESS_WRITE_KEY;
  if (/^\d{1,9}$/.test(wanted) && !unread) {
    try {
      c = await readChange(Number(wanted));
    } catch {
      unread = true;
    }
  }
  if (!c)
    return (
      <div className="grid grid-cols-1 gap-6">
        <h1 className="text-3xl font-semibold tracking-tight">Change request</h1>
        <PlanTabs section="Tickets" />
        <Empty>{unread ? "The change requests couldn't be read. Reload in a minute." : "There is no change request with that number."}</Empty>
      </div>
    );
  const keys = await keyStates().catch(() => ({}) as Awaited<ReturnType<typeof keyStates>>);
  const mates = groups(changes).find((g) => [...g.releases, ...g.carried].some((x) => x.id === c.id));
  const several = !!mates && mates.releases.length > 1;
  const asks = c.state === "held" || c.state === "failed";
  // The newest few, and always the one being looked at.
  const shown = mates?.releases.filter((x, i) => i < 4 || x.id === c.id) ?? [];
  const rest = mates?.releases.filter((x) => !shown.includes(x)) ?? [];
  const onSite = serving(changes, c.app)?.id === c.id;
  const DATA = { none: "Not changed", additive: "Only added to, so the version before still works", breaking: "Changed in a way the version before may not understand" } as const;
  const facts: [string, React.ReactNode][] = [
    ["App", APPS[c.app]],
    ...(c.check && c.state !== "held" ? [["Worth a look", <span key="w" className="whitespace-pre-line">{c.check}</span>] as [string, React.ReactNode]] : []),
    ["Status", STATES[c.state]],
    ["Tickets", <Tickets key="t" ids={c.tickets} />],
    ["Closes when live", c.fixes.length ? <Tickets key="f" ids={c.fixes} /> : "No ticket"],
    ["Opened", zoned(c.createdAt, timeZone)],
    ["Went live", c.liveAt ? zoned(c.liveAt, timeZone) : "Not yet"],
    ["Approval", c.decision ? `${c.decision.answer === "approved" ? "Approved" : "Rejected"} by ${c.decision.by}, ${zoned(c.decision.at, timeZone)}` : c.state === "live" || c.state === "past" ? testsHold(c) ? "Automatic: its tests passed" : "Automatic" : c.state === "held" ? "Waiting for you" : "Automatic"],
    ["Tests", c.kind === "rollback" ? "Done when it was first released" : { off: "Switched off for this release", beside: "Ran alongside, couldn't stop it", required: c.shortSet ? "A short set had to pass; the full set ran alongside" : "Had to pass before going live" }[testMode(c.settings)]],
    ["Version", <span key="v">{versionName(c) || "Numbered when it goes live"} <span className="font-mono text-xs" style={ink3}>{c.sha.slice(0, 12)}</span></span>],
    ...(c.kind === "change" ? [["Stored data", DATA[c.data]] as [string, React.ReactNode]] : []),
  ];
  return (
    <div className="grid grid-cols-1 gap-6">
      <KeepFresh on={isMoving(c) || c.stages.checks?.status === "running" || besideOpen(c)} />
      <header className="dash-rise">
        <p className="dash-eyebrow">{nameOf(c) ? `Change request · ${APPS[c.app]}` : APPS[c.app]}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{nameOf(c) || "Coming next"}</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={ink2}>{several ? `${mates.releases.length} releases that day` : c.title}</p>
      </header>
      <PlanTabs section="Tickets" />
      {asks ? <Todo c={c} /> : null}
      {besideFailed(c) ? <LateTodo c={c} /> : null}
      {mates && (several || mates.carried.length) ? (
        <section aria-label="Releases" className="dash-card px-5 py-2 sm:px-6">
          <ReleaseList releases={shown} open={c.id} timeZone={timeZone} />
          {rest.length ? <Fold title="Earlier that day" value={rest.length}><ReleaseList releases={rest} open={c.id} timeZone={timeZone} /></Fold> : null}
          {mates.carried.length ? <Fold title="Replaced before going live" value={mates.carried.length}><ReleaseList releases={mates.carried} open={c.id} timeZone={timeZone} /></Fold> : null}
        </section>
      ) : null}
      <section aria-label="This release" className="dash-card px-5 py-3 sm:px-6">
        {several ? <h2 className="py-2.5 text-[15px] font-semibold" style={{ color: "#fff" }}>{versionName(c) ? `${versionName(c)}: ` : ""}{c.title}</h2> : null}
        {onSite ? <div className="py-2.5 empty:hidden"><RollbackPanel app={c.app} changes={changes} last4={keys[c.app]?.last4} timeZone={timeZone} /></div> : null}
        <Fold key={`s${c.id}`} title="Stages" value={STATES[c.state]} open={isMoving(c) && !asks}><Flow change={c} timeZone={timeZone} /></Fold>
        <Fold title="Test results" value={resultText([...STAGES.map((id) => c.stages[id]), c.late].flatMap((s) => s?.suites ?? [])) || "None"}><Evidence c={c} timeZone={timeZone} /></Fold>
        <Fold title="Details" value={c.tickets.map(ticketNumber).join(", ")}>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-sm" style={ink2}>
            {facts.map(([k, v]) => <div key={k} className="contents"><dt style={ink3}>{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}
          </dl>
        </Fold>
        <Fold title="History" value={c.log.length}>
          <ol className="grid grid-cols-1 gap-2.5 text-sm" style={ink2}>
            {[...c.log].reverse().map((l, i) => <li key={i}>{l.text}<span className="block text-xs" style={ink3}>{zoned(l.at, timeZone)} · {l.by}</span></li>)}
          </ol>
        </Fold>
      </section>
    </div>
  );
}
