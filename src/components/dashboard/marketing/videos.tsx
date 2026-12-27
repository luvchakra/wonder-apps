import { Check } from "lucide-react";
import { LANGS, OUTLETS, type Cell, type Lang, type Outlet, type VideoRow } from "@/lib/marketing/videos";

const ink2 = { color: "var(--d-ink-2)" };
const soft = { color: "var(--d-ink-3)" };
const line = { borderColor: "var(--d-line)" };
const AMBER = "#ffd479";
const outlets = Object.keys(OUTLETS) as Outlet[];
const langs = Object.keys(LANGS) as Lang[];
/** "28 Dec"; on a phone the month goes under the day. */
function When({ day }: { day: string }) {
  const month = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  return <>{Number(day.slice(8))} <span className="block sm:inline">{month}</span></>;
}

function Mark({ c }: { c?: Cell }) {
  if (!c) return <span style={soft}><span aria-hidden>–</span><span className="sr-only">Not made</span></span>;
  if (c.state === "parts") return <span className="tabular-nums" style={ink2}>{c.done}/{c.total}</span>;
  if (c.state === "live") {
    const tick = <><Check className="mx-auto size-4" style={{ color: "#5fd35f" }} aria-hidden /><span className="sr-only">Live</span></>;
    return c.link ? <a href={c.link} target="_blank" rel="noreferrer" title="Open it" className="block py-1">{tick}</a> : tick;
  }
  if (c.state === "ready") return <span style={ink2}>Ready</span>;
  return <span className="block leading-4 tabular-nums sm:whitespace-nowrap" style={{ color: c.state === "making" ? AMBER : "#fff" }}>{c.day ? <When day={c.day} /> : "Soon"}{c.state === "making" ? <span className="sr-only">, still being made</span> : null}</span>;
}

/** Where every marketing video of an app stands: a tick opens it, a date is when it goes out. */
export function VideoTable({ rows }: { rows: VideoRow[] }) {
  return (
    <>
      <table className="w-full table-fixed text-center text-[11px]">
        <colgroup><col className="w-[28%]" />{outlets.flatMap((o) => langs.map((l) => <col key={`${o}-${l}`} />))}</colgroup>
        <thead style={soft}>
          <tr><td />{outlets.map((o) => <th key={o} scope="colgroup" colSpan={2} className="pb-0.5 font-normal">{OUTLETS[o]}</th>)}</tr>
          <tr><th scope="col" className="pb-1.5 text-left font-normal">Video</th>{outlets.flatMap((o) => langs.map((l) => <th key={`${o}-${l}`} scope="col" className="pb-1.5 font-normal"><abbr title={LANGS[l]} className="no-underline">{l.toUpperCase()}</abbr></th>))}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.subject} className="border-t" style={line}>
              <th scope="row" className="break-words py-1.5 pr-1 text-left text-xs font-normal leading-4" style={{ color: "#fff" }}>{r.subject}</th>
              {outlets.flatMap((o) => langs.map((l) => <td key={`${o}-${l}`} className="py-1"><Mark c={r.cells[`${o}-${l}`]} /></td>))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs" style={soft}>Tick: live, opens it. Date: goes out then; <span style={{ color: AMBER }}>yellow</span>: still being made. Dash: no such version.</p>
    </>
  );
}
