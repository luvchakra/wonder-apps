import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { TimeChart } from "@/components/dashboard/charts";
import { DevMarkdown } from "@/components/dashboard/DevMarkdown";
import { BreakdownBars, Card, Empty, StatTile } from "@/components/dashboard/parts";
import { best, byKind, byWeekday, growth, kept, needsYou, postOf, totals, trend, weekly } from "@/lib/marketing/analysis";
import { bankSince, progressOf } from "@/lib/marketing/calendar";
import { channelRows, type PortalSends } from "@/lib/marketing/channels";
import { fromActivity } from "@/lib/marketing/members";
import { heldBy } from "@/lib/marketing/rules";
import { APPS, KINDS, MODES, PLACES, PLATFORMS, READY_LEAST, STATUSES, type AppId, type Place, type Platform } from "@/lib/marketing/schema";
import type { LastReading, Marketing, StoredAccount, StoredActivity, StoredPost } from "@/lib/marketing/store";
import { addDays } from "@/lib/dashboard/window";
import { videoRows, videoTally } from "@/lib/marketing/videos";
import { Calendar, type CalendarChoice } from "./calendar";
import { ChannelTable } from "./channels";
import { AccountForm, ActivityActions, ControlsForm, KeyForm, MoveDates, NewActivity, PauseAll, PauseChannel, PlanEditor, ReadNow } from "./client";
import { VideoTable } from "./videos";

const ink2 = { color: "var(--d-ink-2)" };
const soft = { color: "var(--d-ink-3)" };
const TZ = "Asia/Kolkata";
const RANGE_DAYS = [7, 30, 90] as const;
const NEXT = 5;
const appOf = (id: AppId) => APPS.find((a) => a.id === id)!;
const count = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("en-IN"));
const dayText = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const instant = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });
const date = (iso: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }) : "—");
const followersWord = (p: Platform) => (p === "youtube" ? "Subscribers" : "Followers");
const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{children}</a>;

export type Props = { m: Marketing; app: AppId; today: string };

export function AppPills({ base, current, all, extra = "" }: { base: string; current: AppId | null; all?: boolean; extra?: string }) {
  const pill = (href: string, label: string, on: boolean) => (
    <Link key={label} href={href} aria-current={on ? "true" : undefined} className="shrink-0 rounded-full px-4 py-2 text-sm" style={{ background: on ? "#fff" : "var(--d-card)", color: on ? "#0c0c0e" : "var(--d-ink-2)" }}>{label}</Link>
  );
  return (
    <nav aria-label="App" className="flex gap-1.5 overflow-x-auto">
      {all ? pill(base, "All apps", current === null) : null}
      {APPS.map((a) => pill(`${base}?app=${a.id}${extra}`, a.name, a.id === current))}
    </nav>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="dash-card p-4 sm:p-5">
      <p className="dash-eyebrow">{label}</p>
      <p className="mt-3 text-[1.6rem] font-semibold leading-none tabular-nums tracking-tight sm:text-[2rem]">{value}</p>
      <p className="mt-3 text-xs" style={soft}>{sub}</p>
    </div>
  );
}

const AppDot = ({ app }: { app: AppId }) => <span className="mr-2 inline-block size-2.5 shrink-0 rounded-full" style={{ background: appOf(app).color }} aria-hidden />;
const DOT = { on: "#0ca30c", paused: "#fab219", off: "#8c8b84" } as const;
const Mode = ({ a }: { a: StoredAccount }) => (
  <span className="inline-flex items-center gap-1.5 text-xs" style={ink2}>
    <span className="size-2 rounded-full" style={{ background: DOT[a.mode] }} aria-hidden />
    {a.url ? MODES[a.mode] : "No account yet"}
  </span>
);

function ReadingNote({ r, a }: { r?: LastReading; a: StoredAccount }) {
  if (!a.url) return null;
  if (r?.problem) return <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>The last reading on {instant(r.at)} failed: {r.problem} {r.ok_at ? `The numbers below are from ${instant(r.ok_at)}.` : ""}</p>;
  if (r?.ok_at) return <p className="text-sm" style={soft}>Read {instant(r.ok_at)}, India time.</p>;
  return <p className="text-sm" style={soft}>{a.platform === "instagram" && !a.keyed ? "Instagram gives no numbers without a key. Add it below." : "Not read yet."}</p>;
}

/** One line each; the wording, numbers and buttons unfold. `short` leaves out the app when the page is about one. */
export function ActivityList({ list, m, today, empty, short }: { list: StoredActivity[]; m: Marketing; today: string; empty: string; short?: boolean }) {
  if (!list.length) return <Empty>{empty}</Empty>;
  return (
    <ul>
      {list.map((a) => {
        const held = heldBy(a, m.controls, m.accounts.find((x) => x.app === a.app && x.platform === a.platform) ?? null, m.activities);
        const waiting = a.status === "planned" || a.status === "approved";
        const late = waiting && !a.making && a.day && a.day < today;
        const post = postOf(a, m.posts);
        const joined = a.status === "done" ? fromActivity(m.members, a) : null;
        return (
          <li key={a.id} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <details className="group py-3">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="flex items-start gap-2 text-sm font-medium" style={{ color: "#fff" }}>
                  <ChevronRight className="mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" style={soft} aria-hidden />
                  {a.title}
                </span>
                <span className="mt-1 block pl-6 text-xs" style={soft}>
                  {[a.making ? "Being made" : STATUSES[a.status], readyForBank(a, m) && a.day !== today ? "as soon as it is ready" : a.day ? `${a.status === "running" ? "since " : ""}${dayText(a.day)}${a.time ? `, ${a.time}` : ""}` : "No date", ...(short ? [] : [appOf(a.app).name]), PLACES[a.platform], ...((KINDS[a.kind] as string) === PLACES[a.platform] ? [] : [KINDS[a.kind]])].join(" · ")}
                </span>
                {a.ask && a.status !== "done" && a.status !== "skipped" ? <span className="mt-1 block pl-6 text-sm" style={{ color: "#ffd479" }}>{a.ask}</span> : null}
                {a.status === "running" && progressOf(a) ? <span className="mt-1 block pl-6 text-sm" style={ink2}>{count(progressOf(a)!.done)} of {count(progressOf(a)!.total)}</span> : null}
                {late ? <span className="mt-1 block pl-6 text-sm" style={{ color: "#ffd479" }}>The date has passed and it isn&apos;t marked done.</span> : null}
              </summary>
              <div className="pl-6">
                {waiting ? <p className="mt-1.5 text-sm" style={ink2}>{held.length ? `On hold: ${held.join(". ")}.` : "Ready to go out."}</p> : null}
                {post ? <p className="mt-1.5 text-sm" style={ink2}>Views {count(post.views)} · Likes {count(post.likes)} · Comments {count(post.comments)}</p> : null}
                {joined ? <p className="mt-1.5 text-sm" style={ink2}>New members through its link: {count(joined)}</p> : null}
                {a.result ? <p className="mt-1.5 whitespace-pre-line text-sm" style={ink2}>{a.result}</p> : null}
                {a.link || a.where ? (
                  <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm" style={ink2}>
                    {a.link ? <Out href={a.link}>See it live</Out> : null}
                    {a.where ? <Out href={a.where}>Page it goes on</Out> : null}
                  </p>
                ) : null}
                {a.text ? (
                  <details className="mt-1.5 text-sm" style={ink2} open={a.status === "planned" || undefined}>
                    <summary className="cursor-pointer text-xs" style={soft}>Wording</summary>
                    <p className="mt-1.5 max-w-3xl whitespace-pre-line break-words">{a.text}</p>
                  </details>
                ) : null}
                <ActivityActions stored={a} today={today} />
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

const soonest = (a: StoredActivity, b: StoredActivity) => `${a.day || "9999"}${a.time || "99"}`.localeCompare(`${b.day || "9999"}${b.time || "99"}`) || a.title.localeCompare(b.title, "en", { numeric: true });
const latest = (a: StoredActivity, b: StoredActivity) => soonest(b, a);
/** Videos without a date are only in the app's table of videos, so that they don't fill the lists. */
const inTableOnly = (a: StoredActivity) => Boolean(a.video && !a.day && a.status !== "done");
const waitingOnes = (l: StoredActivity[]) => l.filter((a) => !inTableOnly(a)).filter((a) => a.status === "planned" || a.status === "approved").sort(soonest);

/** Approved for a channel that is building a bank: it goes out when it is ready, so its date can't be missed. */
const readyForBank = (a: StoredActivity, m: Marketing) => a.status === "approved" && !a.ask && Boolean(bankSince(a, m.accounts));

/** What waits for the founder in marketing, soonest first. */
export const marketingNeeds = (m: Marketing, today: string) => needsYou(m.activities.filter((a) => !readyForBank(a, m)), today, m.controls.approval);

/** One line of an app's card. With children it unfolds. */
function Row({ label, children, more }: { label: string; children: ReactNode; more?: ReactNode }) {
  const line = "grid grid-cols-[7.5rem_minmax(0,1fr)_1rem] items-start gap-x-3 py-2.5 text-sm";
  const body = <><span className="text-xs leading-5" style={soft}>{label}</span><span className="min-w-0">{children}</span></>;
  return (
    <div className="border-t" style={{ borderColor: "var(--d-line)" }}>
      {more ? (
        <details className="group/row">
          <summary className={`${line} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>{body}<ChevronRight className="mt-0.5 size-4 transition-transform group-open/row:rotate-90 motion-reduce:transition-none" style={soft} aria-hidden /></summary>
          <div className="pb-3">{more}</div>
        </details>
      ) : <div className={line}>{body}</div>}
    </div>
  );
}

function Progress({ a }: { a: StoredActivity }) {
  const { done, total } = progressOf(a)!;
  return (
    <span className="mb-2.5 block last:mb-0">
      <span className="flex justify-between gap-3"><span className="truncate">{a.title}</span><span className="shrink-0 tabular-nums" style={ink2}>{count(done)} of {count(total)}</span></span>
      <span className="mt-1 block h-1 overflow-hidden rounded-full" style={{ background: "var(--d-line)" }} aria-hidden><span className="block h-full rounded-full" style={{ width: `${(done / total) * 100}%`, background: appOf(a.app).color }} /></span>
    </span>
  );
}

/** One app in a few lines: how far its long jobs are, and its channels. */
function AppCard({ m, app, today }: Props) {
  const l = m.activities.filter((a) => a.app === app);
  const jobs = l.filter((a) => a.status === "running" && progressOf(a));
  const channels = m.accounts.filter((a) => a.app === app && a.url);
  const videos = videoRows(l, app);
  const v = videoTally(videos);
  return (
    <section className="dash-card p-5" aria-label={appOf(app).name}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold" style={{ color: "#fff" }}><AppDot app={app} />{appOf(app).name}</h2>
        <Link href={`/dashboard/marketing/activities?app=${app}`} className="text-xs underline underline-offset-2" style={ink2}>Everything</Link>
      </header>
      {jobs.length ? <Row label="Under way" more={<ActivityList list={jobs} m={m} today={today} empty="" short />}>{jobs.map((a) => <Progress key={a.id} a={a} />)}</Row> : null}
      {videos.length ? <Row label="Videos" more={<VideoTable rows={videos} />}><span className="tabular-nums">{[`${v.live} live`, ...(v.planned ? [`${v.planned} planned`] : []), ...(v.ready ? [`${v.ready} ready`] : []), ...(v.making ? [`${v.making} being made`] : [])].join(" · ")}</span></Row> : null}
      {channels.map((a) => {
        const t = totals(m.days, a.app, a.platform)?.data;
        const mine = l.filter((x) => x.platform === a.platform);
        const [done, planned] = [mine.filter((x) => x.status === "done").length, waitingOnes(mine).length];
        const parts = [...(done ? [`${done} done`] : []), ...(planned ? [`${planned} planned`] : []), ...(t?.followers == null ? [] : [`${count(t.followers)} ${followersWord(a.platform).toLowerCase()}`]), ...(t?.views == null ? [] : [`${count(t.views)} views`])];
        return (
          <Row key={a.platform} label={PLATFORMS[a.platform]}>
            <Link href={`/dashboard/marketing/${a.platform}?app=${app}`} className="underline underline-offset-2" style={ink2}>{parts.join(" · ") || "Nothing yet"}</Link>{a.ready == null ? null : <span className="ml-3 whitespace-nowrap tabular-nums" style={a.ready < READY_LEAST ? { color: "#ffd479" } : ink2}>{a.ready} {a.ready === 1 ? "video" : "videos"} ready{a.ready < READY_LEAST ? `, fewer than ${READY_LEAST}` : ""}</span>}{a.mode === "on" ? null : <span className="ml-3 whitespace-nowrap"><Mode a={a} /></span>}
          </Row>
        );
      })}
    </section>
  );
}

/** Only what matters now: what needs the founder, where each channel stands, the calendar, then how far each app is. */
export function Overview({ m, today, calendar, sends }: Omit<Props, "app"> & { calendar: CalendarChoice; sends: PortalSends }) {
  const failed = m.readings.filter((r) => r.problem && m.accounts.some((a) => a.url && a.app === r.app && a.platform === r.platform));
  const clock = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  const active = APPS.filter((x) => m.activities.some((a) => a.app === x.id) || m.accounts.some((a) => a.app === x.id && a.url));
  const others = APPS.filter((x) => !active.includes(x));
  const needs = active.map((a) => ({ a, list: needsYou(m.activities.filter((x) => x.app === a.id && !readyForBank(x, m)), today, m.controls.approval) })).filter((x) => x.list.length);
  return (
    <>
      {failed.length ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>Couldn&apos;t read {failed.map((r) => `${appOf(r.app).name} on ${PLATFORMS[r.platform]}`).join(", ")}. The reason is on its page.</p> : null}
      <section className="dash-card px-5 py-4" aria-label="Needs you">
        <h2 className="mb-2 text-[15px] font-semibold" style={{ color: "#fff" }}>Needs you</h2>
        {needs.map(({ a, list }) => (
          <Row key={a.id} label={a.name} more={<ActivityList list={list} m={m} today={today} empty="" short />}>
            <span className="flex gap-2"><span className="font-medium tabular-nums" style={{ color: "#ffd479" }}>{list.length}</span><span className="truncate" style={ink2}>{list[0].ask || list[0].title}</span></span>
          </Row>
        ))}
        {needs.length ? null : <p className="text-sm" style={ink2}>Nothing right now.</p>}
      </section>
      <ChannelTable rows={channelRows(m.activities, m.accounts, sends, today, clock)} today={today} clock={clock} />
      <Calendar m={m} today={today} choice={calendar} apps={active.map((a) => a.id)} />
      {active.length ? <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">{active.map((a) => <AppCard key={a.id} m={m} app={a.id} today={today} />)}</div> : null}
      {others.length ? (
        <p className="text-sm" style={soft}>Nothing yet for {others.map((a, i) => <span key={a.id}>{i ? ", " : ""}<Link href={`/dashboard/marketing/activities?app=${a.id}`} className="underline underline-offset-2">{a.name}</Link></span>)}.</p>
      ) : null}
    </>
  );
}

function manageLinks(a: StoredAccount): [string, string][] {
  if (!a.url) return [];
  if (a.platform === "instagram") return [["Open profile", a.url], ["Edit profile", "https://www.instagram.com/accounts/edit/"], ["Insights", "https://www.instagram.com/accounts/insights/"], ["Messages", "https://www.instagram.com/direct/inbox/"]];
  const studio = `https://studio.youtube.com/channel/${a.channelId}`;
  return [["Open channel", a.url], ["Videos", `${studio}/videos/upload`], ["Playlists", `${studio}/playlists`], ["Comments", `${studio}/comments/inbox`], ["Channel analytics", `${studio}/analytics/tab-overview/period-default`], ["Name, picture and links", `${studio}/editing/profile`]];
}

function PostsTable({ posts, platform }: { posts: StoredPost[]; platform: Platform }) {
  const extra = platform === "instagram";
  const heads = ["Published", "Views", "Likes", "Comments", ...(extra ? ["Reached", "Saved", "Shared"] : [])];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="text-xs" style={soft}><th scope="col" className="pb-2 pr-4 font-medium">{extra ? "Post" : "Video"}</th>{heads.map((h) => <th key={h} scope="col" className="pb-2 pr-4 text-right font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {posts.map((p) => (
            <tr key={p.id} className="border-t" style={{ borderColor: "var(--d-line)" }}>
              <th scope="row" className="max-w-sm py-2.5 pr-4 font-normal">{p.url ? <Out href={p.url}>{p.title}</Out> : p.title}</th>
              <td className="whitespace-nowrap py-2.5 pr-4 text-right" style={ink2}>{date(p.at)}</td>
              {[p.views, p.likes, p.comments, ...(extra ? [p.reach, p.saves, p.shares] : [])].map((v, i) => <td key={i} className="py-2.5 pr-4 text-right tabular-nums" style={ink2}>{count(v)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KeyGuide({ platform }: { platform: Platform }) {
  const steps: ReactNode[] =
    platform === "youtube"
      ? [
          <>Sign in to Google with the account that should own the key and open <Out href="https://console.cloud.google.com/projectcreate">New project</Out>. Name it “WonderApps marketing”. Don&apos;t add billing; it isn&apos;t needed.</>,
          <>Open <Out href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">YouTube Data API v3</Out>, check that project is chosen at the top, and press Enable.</>,
          <>Open <Out href="https://console.cloud.google.com/apis/credentials">Credentials</Out>, press Create credentials, then API key. Under API restrictions choose YouTube Data API v3 only.</>,
          <>Copy the key, paste it above and press Save key. One key works for every app.</>,
        ]
      : [
          <>In Instagram, open <Out href="https://www.instagram.com/accounts/convert_to_professional_account/">Switch to a professional account</Out> and choose Business. It is free.</>,
          <>At <Out href="https://developers.facebook.com/apps/creation/">Meta for Developers</Out>, create an app of the type Business.</>,
          <>In the app&apos;s menu open Instagram, then “API setup with Instagram business login”. Add this Instagram account and press Generate token.</>,
          <>Copy the token, paste it above and press Save key. It is renewed automatically from then on.</>,
        ];
  return (
    <details className="mt-5 text-sm" style={ink2}>
      <summary className="cursor-pointer">How to get the key</summary>
      <ol className="mt-3 grid list-decimal gap-2 pl-5">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </details>
  );
}

const SHOWN = 50;
export function Channel({ m, app, today, platform }: Props & { platform: Platform }) {
  const a = m.accounts.find((x) => x.app === app && x.platform === platform)!;
  const { name, color } = appOf(app);
  const day = totals(m.days, app, platform);
  const t = day?.data;
  const r = m.readings.find((x) => x.app === app && x.platform === platform);
  const posts = m.posts.filter((p) => p.app === app && p.platform === platform).sort((x, y) => y.at.localeCompare(x.at));
  const mine = m.activities.filter((x) => x.app === app && x.platform === platform);
  const done = mine.filter((x) => x.status === "done").sort(latest);
  const partial = t && (t.source === "feed" || platform === "instagram");
  const asOf = day ? dayText(day.day) : undefined;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold">{name} on {PLATFORMS[platform]}</h2>
          <Mode a={a} />
        </div>
        {a.url ? <ReadNow /> : null}
      </div>
      <ReadingNote r={r} a={a} />
      {t ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatTile label={followersWord(platform)} value={t.followers} format="int" color={color} snapshot asOf={asOf} hint={t.followers == null ? "Needs the key below." : a.goal ? `Goal: ${count(a.goal)}` : undefined} />
          <StatTile label={partial ? "Views, items read so far" : "Views, whole channel"} value={t.views} format="int" color={color} snapshot asOf={asOf} />
          <StatTile label={platform === "youtube" ? "Public videos" : "Posts"} value={t.posts} format="int" color={color} snapshot asOf={asOf} />
          <StatTile label="Likes" value={t.likes} format="int" color={color} snapshot asOf={asOf} />
        </div>
      ) : null}
      {a.goal && t?.followers != null ? <p className="text-sm" style={ink2}>{count(t.followers)} of the {count(a.goal)} goal ({Math.floor((t.followers / a.goal) * 100)}%).</p> : null}
      {a.url ? (
        <nav aria-label={`Manage on ${PLATFORMS[platform]}`} className="flex flex-wrap gap-2">
          {manageLinks(a).map(([label, href]) => <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-full px-4 text-sm font-medium" style={{ border: "1px solid var(--d-line)" }}>{label}</a>)}
        </nav>
      ) : null}
      <NewActivity key={`${app}-${platform}`} app={app} platform={platform} today={today} />
      <Card title="Planned"><ActivityList list={waitingOnes(mine)} m={m} today={today} empty="Nothing is planned here." /></Card>
      <Card title="Done" hint={done.length > 10 ? "The latest 10. The rest are under Activities." : undefined}><ActivityList list={done.slice(0, 10)} m={m} today={today} empty="Nothing has been done here yet." /></Card>
      {a.url ? (
        <Card title={platform === "youtube" ? "Videos" : "Posts"} hint={posts.length > SHOWN ? `The newest ${SHOWN} of the ${posts.length} read.` : t?.source === "feed" ? "Without a key, YouTube shows only the newest 15 videos at each reading." : undefined}>
          {posts.length ? <PostsTable posts={posts.slice(0, SHOWN)} platform={platform} /> : <Empty>Nothing has been read yet.</Empty>}
        </Card>
      ) : null}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card title="Channel and limits"><AccountForm key={`${app}-${platform}`} stored={a} /></Card>
        <Card
          title={a.keyed ? "Numbers: key saved" : platform === "youtube" ? "Numbers: get the full picture" : "Numbers: connect Instagram"}
          hint={platform === "youtube" ? "Works without a key for the newest 15 videos. A free key adds subscribers, comments and every video, for all apps at once. It can only read." : "Instagram needs a free key for this profile. The portal uses it only to read numbers."}
        >
          <KeyForm key={`${app}-${platform}`} app={app} platform={platform} keyed={a.keyed} />
          <KeyGuide platform={platform} />
        </Card>
      </div>
    </>
  );
}

const ORDER = ["running", "planned", "approved", "idea", "done", "skipped"] as const;
/** Under way first, then what is still to go out by date, ideas, and the finished ones newest first. */
function inOrder(l: StoredActivity[]) {
  const pick = (s: StoredActivity["status"]) => l.filter((a) => a.status === s);
  return [...pick("running").sort(latest), ...waitingOnes(l), ...pick("idea").sort(soonest), ...pick("done").sort(latest), ...pick("skipped").sort(latest)];
}
const WORD = { running: "under way", planned: "to approve", approved: "approved", idea: "ideas", done: "done", skipped: "skipped" } as const;
const tally = (l: StoredActivity[]) => ORDER.flatMap((s) => { const n = l.filter((a) => a.status === s).length; return n ? [`${n} ${n === 1 && s === "idea" ? "idea" : WORD[s]}`] : []; }).join(", ");

/** One channel at a glance inside the app's page: its state, numbers, limits and the ways to manage it. */
function ChannelStrip({ m, a, waiting }: { m: Marketing; a: StoredAccount; waiting: number }) {
  const t = totals(m.days, a.app, a.platform)?.data;
  return (
    <div className="mb-4 grid gap-3 border-b pb-4" style={{ borderColor: "var(--d-line)" }}>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={ink2}>
        <Mode a={a} />
        <span>{followersWord(a.platform)} {count(t?.followers)}</span>
        <span>Views {count(t?.views)}</span>
        <span>{a.bank ? "Building a bank of videos: no limits" : `At most ${a.perDay} a day, ${a.perWeek} a week`}</span>
        {a.url ? <Out href={a.url}>Open it</Out> : null}
        <Link href={`/dashboard/marketing/${a.platform}?app=${a.app}`} className="underline underline-offset-2">Numbers and settings</Link>
      </p>
      <PauseChannel key={a.version} stored={a} />
      {waiting ? <MoveDates app={a.app} platform={a.platform} count={waiting} /> : null}
    </div>
  );
}

/** One page to run an app's marketing from: what needs the founder, what goes out next, then everything folded by place. */
export function Activities({ m, app, today }: Omit<Props, "app"> & { app: AppId | null }) {
  const l = m.activities.filter((a) => (!app || a.app === app) && !inTableOnly(a));
  const needs = needsYou(l.filter((x) => !readyForBank(x, m)), today, m.controls.approval);
  const next = waitingOnes(l).filter((a) => !needs.includes(a));
  const places = (Object.keys(PLACES) as Place[]).map((p) => ({ p, list: inOrder(l.filter((a) => a.platform === p)), account: app ? m.accounts.find((a) => a.app === app && a.platform === p) : undefined })).filter((x) => x.list.length || x.account?.url);
  return (
    <>
      <Card title={`Needs you (${needs.length})`} hint="Wording to approve for the next two days, open questions, and anything whose date has passed.">
        <ActivityList list={needs} m={m} today={today} empty="Nothing needs you now." short={!!app} />
      </Card>
      <Card title="Next" hint={next.length > NEXT ? `The first ${NEXT} of ${next.length}. The rest are below, by place.` : undefined}>
        <ActivityList list={next.slice(0, NEXT)} m={m} today={today} empty="Nothing else is planned." short={!!app} />
      </Card>
      <Card title="Everything, by place" hint="Nothing is posted from this page: it holds the plan, your approval and the record.">
        {places.length ? places.map(({ p, list, account }) => (
          <details key={p} className="group/place border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="size-4 shrink-0 transition-transform group-open/place:rotate-90 motion-reduce:transition-none" style={soft} aria-hidden />
              <span>
                <span className="block font-medium">{PLACES[p]}</span>
                <span className="mt-0.5 block text-xs" style={soft}>{tally(list) || "nothing yet"}</span>
              </span>
            </summary>
            <div className="pb-3 pl-3 sm:pl-7">
              {account ? <ChannelStrip m={m} a={account} waiting={waitingOnes(list).filter((a) => a.day).length} /> : null}
              <ActivityList list={list} m={m} today={today} empty="Nothing yet." short={!!app} />
            </div>
          </details>
        )) : <Empty>Nothing has been done or planned yet.</Empty>}
      </Card>
      <NewActivity key={app} app={app ?? "wonderworks"} platform="youtube" today={today} />
    </>
  );
}

/** The overall plan, then every dated activity per channel in the order it goes out. */
export function PlanView({ m }: { m: Marketing }) {
  const channels = APPS.flatMap((a) => (Object.keys(PLATFORMS) as Platform[]).map((p) => ({ app: a, p, list: waitingOnes(m.activities.filter((x) => x.app === a.id && x.platform === p && x.day)) }))).filter((c) => c.list.length);
  return (
    <>
      <Card title="Overall plan">
        {m.plan.text ? <DevMarkdown markdown={m.plan.text} base="https://wonderapps.biz/dashboard/marketing/plan" openSections={1} /> : <Empty>No plan has been written yet.</Empty>}
        <div className="mt-5"><PlanEditor stored={m.plan} /></div>
      </Card>
      {channels.map(({ app, p, list }) => (
        <Card key={`${app.id}-${p}`} title={`${app.name} on ${PLATFORMS[p]}: dates`} hint="Times are India time. Open Activities to read the wording and approve it.">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs" style={soft}><th className="py-2 pr-4 font-medium">When</th><th className="py-2 pr-4 font-medium">What</th><th className="py-2 font-medium">Status</th></tr></thead>
              <tbody>
                {list.map((a) => (
                  <tr key={a.id} className="border-t" style={{ borderColor: "var(--d-line)" }}>
                    <td className="whitespace-nowrap py-2 pr-4 tabular-nums" style={ink2}>{dayText(a.day)}{a.time ? `, ${a.time}` : ""}</td>
                    <td className="py-2 pr-4">{a.title}</td>
                    <td className="py-2" style={ink2}>{a.making ? "Being made" : STATUSES[a.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5"><MoveDates app={app.id} platform={p} count={list.length} /></div>
        </Card>
      ))}
    </>
  );
}

const LINE: Record<Platform, string> = { youtube: "#e66767", instagram: "#9085e9" };
export const analysisDays = (v: string | undefined) => RANGE_DAYS.find((d) => `${d}` === v) ?? 30;

export function Analysis({ m, app, today, days }: Props & { days: number }) {
  const range = Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
  const platforms = Object.keys(PLATFORMS) as Platform[];
  const mine = m.activities.filter((a) => a.app === app);
  const series = (k: "followers" | "views") => platforms.map((p) => ({ name: PLATFORMS[p], color: LINE[p], values: trend(m.days, app, p, range, k) })).filter((s) => s.values.some((v) => v != null));
  const followers = series("followers");
  const views = series("views");
  const gained = (s: { values: (number | null)[] }[]) => { const g = s.map((x) => growth(x.values)).filter((v): v is number => v != null); return g.length ? g.reduce((a, b) => a + b, 0) : null; };
  const w = weekly(mine, today, Math.max(4, Math.ceil(days / 7)));
  const k = kept(mine, today, range[0]);
  const posts = m.posts.filter((p) => p.app === app);
  const top = best(posts, 10);
  const inRange = mine.filter((a) => a.day >= range[0] && a.day <= today);
  const chart = (s: typeof views, label: string, waiting: string) => (s.length ? <TimeChart days={range} series={s} format="int" label={label} /> : <Empty>{waiting}</Empty>);
  return (
    <>
      <nav aria-label="Period" className="flex gap-1.5">
        {RANGE_DAYS.map((d) => <Link key={d} href={`/dashboard/marketing/analysis?app=${app}&days=${d}`} aria-current={d === days ? "true" : undefined} className="rounded-full px-3.5 py-1.5 text-xs font-medium" style={{ background: d === days ? "#fff" : "var(--d-card)", color: d === days ? "#0c0c0e" : "var(--d-ink-2)" }}>{d} days</Link>)}
      </nav>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Tile label="New followers" value={count(gained(followers))} sub={gained(followers) == null ? "needs readings on two days" : `in ${days} days`} />
        <Tile label="New views" value={count(gained(views))} sub={gained(views) == null ? "needs readings on two days" : `in ${days} days`} />
        <Tile label="Activities done" value={count(inRange.filter((a) => a.status === "done").length)} sub={`in ${days} days`} />
        <Tile label="Plan kept" value={k.due ? `${Math.floor((k.done / k.due) * 100)}%` : "—"} sub={k.due ? `${k.done} of ${k.due} due were done` : "nothing due yet"} />
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card title="Followers">{chart(followers, "Followers per day", "Needs a key, added under Channels.")}</Card>
        <Card title="Views" hint="Running total. History starts with the first reading; earlier days stay empty.">{chart(views, "Total views per day", "No channel has been read yet.")}</Card>
        <Card title="Activities per week" hint="By the Monday each week starts. The last two weeks are still to come.">
          <TimeChart days={w.map((x) => x.week)} kind="bars" stacked format="int" label="Activities per week" series={[{ name: "Done", color: "#199e70", values: w.map((x) => x.done) }, { name: "Planned", color: "#6b6a64", values: w.map((x) => x.planned) }]} />
        </Card>
        <Card title="What was done, by type"><BreakdownBars items={byKind(inRange, KINDS)} color={appOf(app).color} format="int" /></Card>
      </div>
      <Card title="Best posts and videos" hint="By views, of everything read so far, whatever the period.">
        {top.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="text-xs" style={soft}>{["Title", "Where", "Published", "Views", "Likes, comments, saves, shares"].map((h, i) => <th key={h} scope="col" className={`pb-2 pr-4 font-medium ${i > 2 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
              <tbody>
                {top.map((p) => (
                  <tr key={`${p.platform}-${p.id}`} className="border-t" style={{ borderColor: "var(--d-line)" }}>
                    <th scope="row" className="max-w-sm py-2.5 pr-4 font-normal">{p.url ? <Out href={p.url}>{p.title}</Out> : p.title}</th>
                    <td className="py-2.5 pr-4" style={ink2}>{PLATFORMS[p.platform]}</td>
                    <td className="whitespace-nowrap py-2.5 pr-4" style={ink2}>{date(p.at)}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums" style={ink2}>{count(p.views)}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums" style={ink2}>{count(p.reactions)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Nothing has been read yet.</Empty>}
      </Card>
      <Card title="Typical views by publishing day" hint="The middle value for each weekday, for weekdays with at least three items. A hint, not proof: older items have had longer to be watched.">
        <Weekdays posts={posts} color={appOf(app).color} />
      </Card>
    </>
  );
}

function Weekdays({ posts, color }: { posts: StoredPost[]; color: string }) {
  const d = byWeekday(posts, TZ);
  if (!d.length) return <Empty>Needs at least three items published on the same weekday.</Empty>;
  const max = Math.max(...d.map((x) => x.value), 1);
  return (
    <ul className="grid gap-2.5">
      {d.map((x) => (
        <li key={x.label}>
          <div className="mb-1 flex justify-between text-xs"><span style={ink2}>{x.label}</span><strong className="tabular-nums">{count(x.value)}</strong></div>
          <div className="h-2 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.07)" }}><div className="h-full rounded-full" style={{ width: `${(x.value / max) * 100}%`, background: color }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function ControlsView({ m }: { m: Marketing }) {
  return (
    <>
      <Card title={m.controls.paused ? "All marketing is paused" : "Marketing is allowed"} hint="Holds every post and comment, for every app. Nothing already published is touched.">
        <PauseAll paused={m.controls.paused} version={m.controls.version} />
      </Card>
      <Card title="Rules for every app" hint="Claude checks these before posting anything. Times are India time.">
        <ControlsForm stored={m.controls} />
      </Card>
      <Card title="Per channel" hint="Open a channel to turn it on or off, or to change its limits and goal.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead><tr className="text-xs" style={soft}>{["App", "Channel", "Marketing", "Most per day", "Most per week"].map((h) => <th key={h} scope="col" className="pb-2 pr-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {m.accounts.map((a) => (
                <tr key={`${a.app}-${a.platform}`} className="border-t" style={{ borderColor: "var(--d-line)" }}>
                  <th scope="row" className="py-2.5 pr-4 font-medium">{appOf(a.app).name}</th>
                  <td className="py-2.5 pr-4"><Link href={`/dashboard/marketing/${a.platform}?app=${a.app}`} className="underline underline-offset-2">{PLATFORMS[a.platform]}</Link></td>
                  <td className="py-2.5 pr-4"><Mode a={a} /></td>
                  <td className="py-2.5 pr-4 tabular-nums" style={ink2}>{a.perDay}</td>
                  <td className="py-2.5 pr-4 tabular-nums" style={ink2}>{a.perWeek}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
