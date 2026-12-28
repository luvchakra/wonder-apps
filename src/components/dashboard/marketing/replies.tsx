import type { AnswerRow } from "@/lib/marketing/channels";
import { ANSWERS, APPS, type AnswerKind } from "@/lib/marketing/schema";

const ink2 = { color: "var(--d-ink-2)" };
const soft = { color: "var(--d-ink-3)" };
const short = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
/** A yes or a question waits for someone; the rest is only for the record. */
const OPEN = new Set<AnswerKind>(["yes", "question"]);
const SHOWN = 5;

function List({ rows }: { rows: AnswerRow[] }) {
  return (
    <ul>
      {rows.map((r, i) => (
        <li key={i} className="grid gap-x-4 border-t py-2 text-sm leading-5 sm:grid-cols-[minmax(0,13rem)_8rem_minmax(0,1fr)]" style={{ borderColor: "var(--d-line)" }}>
          <p style={{ color: "#fff" }}>{r.who}<span className="block text-xs leading-5" style={ink2}>{APPS.find((a) => a.id === r.app)!.name}, {short(r.on)}</span></p>
          <p style={OPEN.has(r.kind) ? { color: "#ffd479" } : ink2}>{ANSWERS[r.kind]}</p>
          <p className="min-w-0" style={ink2}>{r.said}{r.next ? <span className="block text-xs leading-5" style={soft}>Next: {r.next}</span> : null}</p>
        </li>
      ))}
    </ul>
  );
}

/** Who answered our emails and what happens next. The newest few show; the rest is folded. */
export function Replies({ rows }: { rows: AnswerRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="dash-card px-4 py-4 sm:px-5" aria-label="Replies to our emails">
      <h2 className="mb-2 text-[15px] font-semibold" style={{ color: "#fff" }}>Replies to our emails</h2>
      <List rows={rows.slice(0, SHOWN)} />
      {rows.length > SHOWN ? <details className="text-sm" style={ink2}><summary className="cursor-pointer py-1">{rows.length - SHOWN} earlier</summary><List rows={rows.slice(SHOWN)} /></details> : null}
    </section>
  );
}
