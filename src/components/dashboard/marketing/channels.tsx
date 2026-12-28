import Link from "next/link";
import type { ChannelRow } from "@/lib/marketing/channels";
import { APPS, PLACES } from "@/lib/marketing/schema";

const ink2 = { color: "var(--d-ink-2)" };
const soft = { color: "var(--d-ink-3)" };
const short = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const PAGE = { youtube: "youtube", instagram: "instagram", email: "" } as const;
const sub = "block whitespace-nowrap text-xs leading-5";

function Comments({ r }: { r: ChannelRow }) {
  return r.comments.map((c) => <span key={c.text} className="block">{c.text}{c.on ? <span className="whitespace-nowrap" style={soft}> ({short(c.on)})</span> : null}</span>);
}

/** Where every channel stands and what holds it up. Worked out from the records each time the page opens. */
export function ChannelTable({ rows, today, clock }: { rows: ChannelRow[]; today: string; clock: string }) {
  if (!rows.length) return null;
  return (
    <section className="dash-card px-4 py-4 sm:px-5" aria-label="Where each channel stands">
      <header className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-[15px] font-semibold" style={{ color: "#fff" }}>Where each channel stands</h2>
        <p className="text-xs tabular-nums" style={soft}>As of {short(today)}, {clock} IST</p>
      </header>
      <table className="w-full text-left text-sm">
        <thead className="text-xs" style={soft}>
          <tr>
            <th scope="col" className="pb-1.5 font-normal">Channel</th>
            <th scope="col" className="pb-1.5 pr-3 text-right font-normal sm:pr-6">Out</th>
            <th scope="col" className="pb-1.5 pr-3 font-normal sm:pr-6">Still to go</th>
            <th scope="col" className="pb-1.5 font-normal sm:pr-6">Next</th>
            <th scope="col" className="hidden w-[38%] pb-1.5 font-normal sm:table-cell">Comments</th>
          </tr>
        </thead>
        {rows.map((r) => {
          const app = APPS.find((a) => a.id === r.app)!;
          return (
            <tbody key={`${r.app} ${r.place}`} className="border-t align-top tabular-nums leading-5" style={{ borderColor: "var(--d-line)" }}>
              <tr>
                <th scope="row" className="py-2 pr-2 font-normal">
                  <Link href={`/dashboard/marketing${r.place && PAGE[r.place] ? `/${PAGE[r.place]}` : ""}?app=${r.app}`} style={{ color: "#fff" }}>{app.name}<span className={sub} style={ink2}>{r.place ? PLACES[r.place] : "No accounts yet"}</span></Link>
                </th>
                <td className="py-2 pr-3 text-right sm:pr-6">{r.out}</td>
                <td className="py-2 pr-3 sm:pr-6">
                  {r.toGo || !r.ready ? r.toGo : `${r.ready} ready`}
                  {r.until ? <span className={sub} style={ink2}>until {short(r.until)}</span> : null}
                </td>
                <td className="py-2 sm:pr-6">
                  {r.next ? <>{r.next.day === today ? "Today" : short(r.next.day)}{r.next.time ? `, ${r.next.time}` : ""}</> : <span style={soft}>No date</span>}
                  {r.today ? <span className={sub} style={ink2}>{r.today} today</span> : null}
                  {r.next && r.mail?.perDay ? <span className={sub} style={ink2}>{r.mail.perDay} a day</span> : null}
                </td>
                <td className="hidden py-2 text-xs leading-5 sm:table-cell" style={{ color: "#ffd479" }}><Comments r={r} />{r.mail?.checked ? <Answers mail={r.mail} /> : null}</td>
              </tr>
              {r.comments.length || r.mail?.checked ? <tr className="sm:hidden"><td colSpan={4} className="pb-2.5 text-xs leading-5" style={{ color: "#ffd479" }}><Comments r={r} />{r.mail?.checked ? <Answers mail={r.mail} /> : null}</td></tr> : null}
            </tbody>
          );
        })}
      </table>
      <p className="mt-1 text-xs" style={soft}>Out: videos live, or emails sent. Course videos aren&apos;t counted.</p>
    </section>
  );
}

const some = (n: number, one: string) => `${n || "No"} ${n === 1 ? one : one.endsWith("y") ? `${one.slice(0, -1)}ies` : `${one}s`}`;
function Answers({ mail }: { mail: NonNullable<ChannelRow["mail"]> }) {
  return <span className="block" style={ink2}>{some(mail.replies, "reply")}, {some(mail.bounces, "bounce").toLowerCase()} <span className="whitespace-nowrap" style={soft}>(checked {short(mail.checked)})</span></span>;
}
