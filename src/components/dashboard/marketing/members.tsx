import { SERIES_COLORS } from "@/lib/dashboard/colors";
import Link from "next/link";
import { TimeChart } from "@/components/dashboard/charts";
import { BreakdownBars, Card, Empty, Fold } from "@/components/dashboard/parts";
import { addDays } from "@/lib/dashboard/window";
import { between, byLanding, byLink, bySource, NOT_YET, since, SOURCES, sum, type AppMembers } from "@/lib/marketing/members";
import { MEMBER_APPS } from "@/lib/marketing/members-store";
import { APPS, PLACES, type AppId } from "@/lib/marketing/schema";
import type { Marketing } from "@/lib/marketing/store";

const ink2 = { color: "var(--d-ink-2)" };
const soft = { color: "var(--d-ink-3)" };
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const n = (v: number) => v.toLocaleString("en-IN");
const MEDIUM: Record<string, string> = { video: "video", post: "post", profile: "profile link", social: "added by the network", story: "story", ad: "advert", invite: "invitation email", promotion: "promotional email", member: "shared by a member" };
const Head = ({ cells, right }: { cells: string[]; right: number }) => (
  <thead><tr className="text-xs" style={soft}>{cells.map((h, i) => <th key={h} scope="col" className={`pb-2 pr-4 font-medium ${i === right ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
);
const reason = (a?: AppMembers) => (!a ? "Not read yet." : a.problem && a.problem in NOT_YET ? NOT_YET[a.problem as keyof typeof NOT_YET] : a.problem ? `Couldn't be read: ${a.problem}` : "");

/** How many joined each app, and what brought most of them. An app's name opens its own results. */
export function AllMembers({ m, today, days }: { m: Marketing; today: string; days: number }) {
  const from = addDays(today, 1 - days);
  return (
    <>
      <PeriodTabs href="/dashboard/marketing/members?" days={days} />
      <Card title="All apps" hint={`New members in the last ${days} days. Totals only; who they are is under Overview, Users.`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <Head cells={["App", "New members", "Most came from"]} right={1} />
            <tbody>
              {MEMBER_APPS.map((a) => {
                const x = m.members.find((y) => y.app === a.id);
                const l = between(x?.rows ?? [], from, today);
                const top = bySource(l).find((s) => s.source !== "unknown");
                return (
                  <tr key={a.id} className="border-t" style={{ borderColor: "var(--d-line)" }}>
                    <th scope="row" className="py-2.5 pr-4 font-medium"><span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: a.color }} aria-hidden /><Link href={`/dashboard/marketing/analysis?app=${a.id}&days=${days}`} className="underline underline-offset-2">{a.name}</Link></th>
                    <td className="py-2.5 pr-4 text-right tabular-nums" style={ink2}>{x?.okAt ? n(sum(l)) : "—"}</td>
                    <td className="py-2.5 pr-4" style={ink2}>{[top ? `${top.label} (${n(top.value)})` : x?.okAt ? "—" : "", reason(x)].filter(Boolean).join(". ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

export const PeriodTabs = ({ href, days }: { href: string; days: number }) => (
  <nav aria-label="Period" className="flex gap-1.5">
    {[7, 30, 90].map((d) => <Link key={d} href={`${href}days=${d}`} aria-current={d === days ? "true" : undefined} className="rounded-full px-3.5 py-1.5 text-xs font-medium" style={{ background: d === days ? "#fff" : "var(--d-card)", color: d === days ? "#0c0c0e" : "var(--d-ink-2)" }}>{d} days</Link>)}
  </nav>
);

/** Where one app's new members came from, and what was posted on the days they joined. */
export function Members({ m, app, today, days }: { m: Marketing; app: AppId; today: string; days: number }) {
  const from = addDays(today, 1 - days);
  const chosen = m.members.find((x) => x.app === app);
  const rows = between(chosen?.rows ?? [], from, today);
  const start = since(chosen?.rows ?? []);
  const range = Array.from({ length: days }, (_, i) => addDays(from, i));
  const sources = bySource(rows);
  const shown = sources.slice(0, 5);
  const rest = new Set(sources.slice(5).map((s) => s.source));
  const colors = SERIES_COLORS;
  const perDay = (pick: (s: string) => boolean) => range.map((d) => sum(rows.filter((r) => r.day === d && pick(r.source))));
  const mine = m.activities.filter((a) => a.app === app);
  const dated = range.filter((d) => rows.some((r) => r.day === d) || mine.some((a) => a.day === d && a.status === "done")).reverse();
  const app_ = APPS.find((a) => a.id === app)!;
  return (
    <>
      {!chosen?.okAt ? <Card title="New members"><Empty>{reason(chosen)}</Empty></Card> : (
        <>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card title="Where they came from" hint={`${start ? `Recorded since ${day(start)}. ` : "Nothing has been recorded yet. "}"Not known" joined before that. "Direct" typed the address, or came back later: only the visit in which someone joins is looked at.`}>
              <BreakdownBars items={sources} color={app_.color} format="int" />
            </Card>
            <Card title="New members per day">
              {rows.length ? <TimeChart days={range} kind="bars" stacked format="int" label="New members per day by source" series={[...shown.map((s, i) => ({ name: s.label, color: s.source === "unknown" ? "#6b6a64" : colors[i], values: perDay((x) => x === s.source) })), ...(rest.size ? [{ name: "All others", color: "#c3c2b7", values: perDay((x) => rest.has(x as never)) }] : [])]} /> : <Empty>Nobody joined in this period.</Empty>}
            </Card>
          </div>
          <section className="dash-card px-5 sm:px-6" aria-label="More about new members">
          <Fold title="Which link brought them" value="Post, email or shared link">
            <p className="mb-3 text-xs" style={soft}>Links in Instagram captions and YouTube Shorts can&apos;t be tapped, so members from those show under the profile link and never under one reel.</p>
            {byLink(rows).length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <Head cells={["Link", "Source", "New members"]} right={2} />
                  <tbody>
                    {byLink(rows).slice(0, 30).map((l) => {
                      const a = mine.find((x) => x.id === l.campaign && x.platform === l.source);
                      return (
                        <tr key={`${l.source}-${l.medium}-${l.campaign}`} className="border-t" style={{ borderColor: "var(--d-line)" }}>
                          <th scope="row" className="py-2.5 pr-4 font-normal">{a?.link ? <a href={a.link} target="_blank" rel="noreferrer" className="underline underline-offset-2">{a.title}</a> : (a?.title ?? l.campaign)}</th>
                          <td className="py-2.5 pr-4" style={ink2}>{[SOURCES[l.source], MEDIUM[l.medium] ?? l.medium].filter(Boolean).join(", ")}</td>
                          <td className="py-2.5 pr-4 text-right tabular-nums" style={ink2}>{n(l.value)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <Empty>Nobody has joined through a tagged link in this period.</Empty>}
          </Fold>
          <Fold title="Day by day, next to what was posted">
            {dated.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <Head cells={["Day", "New members", "Posted that day"]} right={1} />
                  <tbody>
                    {dated.map((d) => (
                      <tr key={d} className="border-t align-top" style={{ borderColor: "var(--d-line)" }}>
                        <th scope="row" className="whitespace-nowrap py-2.5 pr-4 font-normal">{day(d)}</th>
                        <td className="py-2.5 pr-4 text-right tabular-nums" style={ink2}>{n(sum(rows.filter((r) => r.day === d)))}</td>
                        <td className="py-2.5 pr-4" style={ink2}>{mine.filter((a) => a.day === d && a.status === "done").map((a) => `${a.title} (${PLACES[a.platform]})`).join("; ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty>Nobody joined and nothing was posted in this period.</Empty>}
          </Fold>
          <Fold title="First page they opened" value={byLanding(rows)[0]?.label}><BreakdownBars items={byLanding(rows).slice(0, 12)} color={app_.color} format="int" /></Fold>
          </section>
        </>
      )}
    </>
  );
}
