import Link from "next/link";
import { Check, Circle, CircleSlash, Clock, Loader, Pause, X } from "lucide-react";
import { zoned } from "@/components/dashboard/releases/time";
import { changePath, nameOf, DEFAULTS, resultText, STAGE, STAGES, testMode, testsBeside, type Change, type ChangeRow, type Settings, type Stage, type StageId } from "@/lib/releases/model";

/* Status colours are marks, never text colours: the icon and its word both say the status. */
const LOOK = {
  passed: { color: "var(--d-good)", word: "Passed", Icon: Check },
  failed: { color: "var(--d-bad)", word: "Failed", Icon: X },
  waiting: { color: "var(--d-warn)", word: "Waiting for you", Icon: Pause },
  soon: { color: "#3987e5", word: "Waiting to start", Icon: Clock },
  running: { color: "#3987e5", word: "Running now", Icon: Loader },
  skipped: { color: "var(--d-ink-3)", word: "Done when it was first released", Icon: Check },
  unseen: { color: "var(--d-ink-3)", word: "Not recorded", Icon: Circle },
  none: { color: "var(--d-ink-3)", word: "Not reached", Icon: Circle },
  off: { color: "var(--d-ink-3)", word: "Off", Icon: CircleSlash },
} as const;
type Look = keyof typeof LOOK;

/** What a stage reached means in words. Going live isn't "passed" in anybody's language. */
const wordOf = (label: string, look: Look) => (look === "passed" && label === STAGE.golive.label ? "Done" : LOOK[look].word);

export function StatusMark({ look }: { look: Look }) {
  const { color, Icon } = LOOK[look];
  const plain = look === "none" || look === "unseen" || look === "off";
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-full border-2 ${look === "off" ? "border-dashed" : ""}`} style={{ borderColor: color, background: `color-mix(in oklab, ${color} ${look === "off" ? 0 : 20}%, var(--d-card))` }}>
      <Icon className={`size-4 ${look === "running" ? "motion-safe:animate-spin" : ""}`} style={{ color: plain ? color : "#fff" }} strokeWidth={plain ? 2 : 3} aria-hidden />
    </span>
  );
}

const minutes = (s: Stage) => {
  if (!s.ended) return "";
  const m = Math.round((Date.parse(s.ended) - Date.parse(s.at)) / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : "under a minute";
};

type Node = { label: string; what: string; look: Look; stage?: Stage };

function Body({ n, timeZone, explain }: { n: Node; timeZone: string; explain: boolean }) {
  const s = n.stage;
  const ink3 = { color: "var(--d-ink-3)" };
  return (
    <div className="min-w-0">
      <p className="text-sm font-semibold" style={{ color: n.look === "off" ? "var(--d-ink-3)" : "#fff" }}>{n.label}</p>
      <p className="text-xs" style={{ color: "var(--d-ink-2)" }}>{wordOf(n.label, n.look)}{s?.ended ? <span style={ink3}> · {minutes(s)}</span> : s && n.look !== "none" ? <span style={ink3}> · since {zoned(s.at, timeZone)}</span> : null}</p>
      {s?.suites?.length ? <p className="mt-0.5 text-xs" style={ink3}>{resultText(s.suites)}</p> : null}
      {explain ? <p className="mt-0.5 text-xs" style={ink3}>{n.what}</p> : null}
    </div>
  );
}

/** Off the main line: what runs beside the release, or doesn't run at all. */
function Side({ title, nodes, timeZone, explain }: { title: string; nodes: Node[]; timeZone: string; explain: boolean }) {
  if (!nodes.length) return null;
  return (
    <section aria-label={title} className="rounded-2xl border border-dashed p-3.5" style={{ borderColor: "rgba(255,255,255,0.28)" }}>
      <p className="mb-3 text-xs font-medium" style={{ color: "var(--d-ink-2)" }}>{title}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">{nodes.map((n) => <li key={n.label} className="flex gap-3"><StatusMark look={n.look} /><Body n={n} timeZone={timeZone} explain={explain} /></li>)}</ul>
    </section>
  );
}

/**
 * A change's way to the live site. On the main line is only what it must pass; what runs beside it, or is
 * switched off, stands apart. Left to right on a computer, top to bottom on a phone. Without a change, the
 * route the app's settings give the next one.
 */
export function Flow({ change: c, settings, timeZone }: { change?: Change & { id: number }; settings?: Settings; timeZone: string }) {
  // A pull request hasn't started its release, so it will follow the settings of now.
  const s = c && c.state !== "proposed" ? c.settings : (settings ?? DEFAULTS);
  const mode = testMode(s);
  const rollback = c?.kind === "rollback";
  // Changes from before the settings had everything on one line.
  const main = STAGES.filter((id) => (id === "test" || id === "candidate" ? mode === "required" || rollback || c?.stages[id] : id === "live" ? !s : true));
  const mainLook = (id: StageId): Look =>
    c?.stages[id]?.status ?? (rollback && id !== "golive" && id !== "live" ? "skipped" : c && main.slice(main.indexOf(id) + 1).some((x) => c.stages[x]) ? "unseen" : "none");
  const sideLook = (x: Stage | undefined): Look => (x?.status === "waiting" ? "soon" : (x?.status ?? "none"));
  const line: Node[] = main.map((id) => ({ ...STAGE[id], look: mainLook(id), stage: c?.stages[id] }));
  const tests = { label: "Automatic tests", what: "Unit and browser tests, with test data only." };
  const beside = c && c.state !== "proposed" ? testsBeside(c) : mode === "beside";
  const alongside: Node[] = !s ? [] : [...(beside ? [{ ...tests, look: sideLook(c?.late), stage: c?.late }] : []), ...(s.live ? [{ ...STAGE.live, look: sideLook(c?.stages.live), stage: c?.stages.live }] : [])];
  const off: Node[] = !s ? [] : [...(mode === "off" && !rollback && !c?.stages.test ? [{ ...tests, look: "off" as const }] : []), ...(s.live ? [] : [{ ...STAGE.live, look: "off" as const }])];
  return (
    <div className="grid grid-cols-1 gap-4">
      <ol aria-label={c ? `Stages of ${c.title}` : "The stages"} className="flow grid grid-cols-1 lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none">
        {line.map((n, i) => (
          <li key={n.label} aria-current={n.look === "running" || n.look === "waiting" || n.look === "failed" ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0 lg:flex-col lg:gap-2.5 lg:pb-0 lg:pr-4">
            {i < line.length - 1 ? <span aria-hidden className="absolute bottom-0 left-[17px] top-9 w-0.5 lg:bottom-auto lg:left-9 lg:right-0 lg:top-[17px] lg:h-0.5 lg:w-auto" style={{ background: n.look === "passed" || n.look === "skipped" ? "var(--d-good)" : "rgba(255,255,255,0.16)" }} /> : null}
            <StatusMark look={n.look} />
            <Body n={n} timeZone={timeZone} explain={!c} />
          </li>
        ))}
      </ol>
      <Side title="Runs alongside, doesn’t stop the release" nodes={alongside} timeZone={timeZone} explain={!c} />
      <Side title="Switched off" nodes={off} timeZone={timeZone} explain={false} />
    </div>
  );
}

export const ChangeLink = ({ c, children }: { c: ChangeRow; children?: React.ReactNode }) => (
  <Link href={changePath(c)} style={{ color: "#fff" }}>
    {nameOf(c) ? <><span className="font-medium tabular-nums underline underline-offset-2">{nameOf(c)}</span>{children}</> : <span className="underline underline-offset-2">{c.title}</span>}
  </Link>
);
