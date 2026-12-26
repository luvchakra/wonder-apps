import Link from "next/link";
import { Check, Circle, Loader, Pause, X } from "lucide-react";
import { zoned } from "@/components/dashboard/releases/time";
import { changeNumber, changePath, resultText, STAGE, STAGES, type Change, type Stage, type StageId } from "@/lib/releases/model";

/* Status colours are marks, never text colours: the icon and its word both say the status. */
const LOOK = {
  passed: { color: "var(--d-good)", word: "Passed", Icon: Check },
  failed: { color: "var(--d-bad)", word: "Failed", Icon: X },
  waiting: { color: "var(--d-warn)", word: "Waiting for you", Icon: Pause },
  running: { color: "#3987e5", word: "Running now", Icon: Loader },
  skipped: { color: "var(--d-ink-3)", word: "Done when it was first released", Icon: Check },
  unseen: { color: "var(--d-ink-3)", word: "Not recorded", Icon: Circle },
  none: { color: "var(--d-ink-3)", word: "Not reached", Icon: Circle },
} as const;
type Look = keyof typeof LOOK;

/** A rollback puts back a version that already passed the first three stages. A stage that was passed by without a report says so. */
const lookOf = (id: StageId, c: Change | undefined): Look =>
  c?.stages[id]?.status ??
  (c?.kind === "rollback" && id !== "golive" && id !== "live" ? "skipped" : c && STAGES.slice(STAGES.indexOf(id) + 1).some((s) => c.stages[s]) ? "unseen" : "none");
/** What a stage reached means in words. The last two stages aren't "passed" in anybody's language. */
const wordOf = (id: StageId, look: Look) => (look !== "passed" ? LOOK[look].word : id === "golive" ? "Done" : LOOK.passed.word);

export function StatusMark({ look }: { look: Look }) {
  const { color, Icon } = LOOK[look];
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-full border-2" style={{ borderColor: color, background: `color-mix(in oklab, ${color} 20%, var(--d-card))` }}>
      <Icon className={`size-4 ${look === "running" ? "motion-safe:animate-spin" : ""}`} style={{ color: Icon === Circle ? color : "#fff" }} strokeWidth={Icon === Circle ? 2 : 3} aria-hidden />
    </span>
  );
}

const minutes = (s: Stage) => {
  if (!s.ended) return "";
  const m = Math.round((Date.parse(s.ended) - Date.parse(s.at)) / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : "under a minute";
};

/** The five stages as a flow: left to right on a computer, top to bottom on a phone. Without a change, the empty route. */
export function Flow({ change, timeZone }: { change?: Change & { id: number }; timeZone: string }) {
  return (
    <ol aria-label={change ? `Stages of ${changeNumber(change.id)}` : "The stages"} className="flow grid grid-cols-1 lg:grid-cols-5">
      {STAGES.map((id, i) => {
        const s = change?.stages[id];
        const look = lookOf(id, change);
        const next = i < STAGES.length - 1;
        return (
          <li key={id} aria-current={look === "running" || look === "waiting" || look === "failed" ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0 lg:flex-col lg:gap-2.5 lg:pb-0 lg:pr-4">
            {next ? <span aria-hidden className="absolute bottom-0 left-[17px] top-9 w-0.5 lg:bottom-auto lg:left-9 lg:right-0 lg:top-[17px] lg:h-0.5 lg:w-auto" style={{ background: look === "passed" || look === "skipped" ? "var(--d-good)" : "rgba(255,255,255,0.16)" }} /> : null}
            <StatusMark look={look} />
            <div className="min-w-0">
              <p className="text-sm font-semibold" style={{ color: "#fff" }}>{STAGE[id].label}</p>
              <p className="text-xs" style={{ color: "var(--d-ink-2)" }}>{wordOf(id, look)}{s?.ended ? <span style={{ color: "var(--d-ink-3)" }}> · {minutes(s)}</span> : s && look !== "none" ? <span style={{ color: "var(--d-ink-3)" }}> · since {zoned(s.at, timeZone)}</span> : null}</p>
              {s?.suites?.length ? <p className="mt-0.5 text-xs" style={{ color: "var(--d-ink-3)" }}>{resultText(s.suites)}</p> : null}
              {!change ? <p className="mt-0.5 text-xs" style={{ color: "var(--d-ink-3)" }}>{STAGE[id].what}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export const ChangeLink = ({ id, children }: { id: number; children?: React.ReactNode }) => (
  <Link href={changePath(id)} style={{ color: "#fff" }}>
    <span className="font-medium tabular-nums underline underline-offset-2">{changeNumber(id)}</span>
    {children}
  </Link>
);
