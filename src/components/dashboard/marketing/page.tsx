import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/dashboard/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { activityChat } from "@/lib/dashboard/chat-links";
import { cookieNames, dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { zonedDate } from "@/lib/dashboard/window";
import { APPS, isApp } from "@/lib/marketing/schema";
import { readMarketingOnce, type Marketing } from "@/lib/marketing/store";
import { readPlansOnce } from "@/lib/plans/store";
import { readSends } from "@/lib/promotions/store";
import { heldChannel, openKept, together, youtubeRedirectUri } from "@/lib/marketing/youtube/connect";
import { readQueue } from "@/lib/marketing/youtube/queue";
import { calendarChoice } from "./calendar";
import { AllMembers, Members } from "./members";
import { Uploader } from "./upload";
import { Analysis, analysisDays, Channel, ControlsView, Overview, PlanView } from "./views";

export const VIEWS = {
  overview: { title: "Marketing" },
  plan: { title: "Plan and rules" },
  youtube: { title: "YouTube" },
  instagram: { title: "Instagram" },
  activities: { title: "Marketing" },
  analysis: { title: "Results" },
  members: { title: "New members" },
  controls: { title: "Plan and rules" },
  upload: { title: "Upload to YouTube" },
} as const;
export type View = keyof typeof VIEWS;

const PROBLEM: Record<Exclude<Marketing["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Marketing isn't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  not_set_up: { title: "The storage for marketing isn't set up yet", hint: "Run supabase/migrations/0018_marketing.sql in the WonderApps database, then reload this page." },
  error: { title: "Marketing couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/** One frame for the Marketing pages: heading and what is wrong, if anything. With an app in the address they show that app alone, inside its tab. */
export async function MarketingPage({ view, searchParams }: { view: View; searchParams: Search }) {
  const q = await searchParams;
  const app = isApp(q.app) ? q.app : undefined;
  const now = view === "overview" || view === "activities";
  const [m, sends, plans] = await Promise.all([readMarketingOnce(), now ? readSends() : null, now ? readPlansOnce() : null]);
  // A channel belongs to an app. Without one, start where there is an account.
  if (!app && (view === "youtube" || view === "instagram") && m.state === "ok") redirect(`/dashboard/marketing/${view}?app=${m.accounts.find((a) => a.url && a.platform === view)?.app ?? APPS[0].id}`);
  const today = zonedDate(new Date(), dashboardConfig.timeZone());
  const days = analysisDays(typeof q.days === "string" ? q.days : undefined);
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title={VIEWS[view].title} />
      {m.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{m.unreadable} saved {m.unreadable === 1 ? "record" : "records"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {m.state !== "ok" ? <Card title={PROBLEM[m.state].title} hint={PROBLEM[m.state].hint}>{null}</Card> : (
        <>
          {m.controls.paused && view !== "controls" ? <p role="status" className="text-sm" style={{ color: "#ffd479" }}>All marketing is paused. Resume it under Shared, Marketing, Plan and rules.</p> : null}
          {now ? <Overview m={m} today={today} sends={sends} calendar={calendarChoice(q, today)} only={app} chat={(a) => activityChat(a, plans?.plans.businesses ?? [])} />
            : view === "upload" ? <Upload m={m} q={q} />
            : view === "plan" || view === "controls" ? <><ControlsView m={m} /><PlanView m={m} /></>
            : !app ? <AllMembers m={m} today={today} days={days} />
            : view === "youtube" || view === "instagram" ? <Channel m={m} app={app} today={today} platform={view} />
            : <><Analysis m={m} app={app} today={today} days={days} /><Members m={m} app={app} today={today} days={days} /></>}
        </>
      )}
    </div>
  );
}

/** Uploads go from the founder's own browser, or from the server's list of Google Drive files. The page gets the channels' names, never a key. */
async function Upload({ m, q }: { m: Marketing; q: Awaited<Search> }) {
  const { email } = await requireSession();
  const mine = openKept((await cookies()).get(cookieNames().youtube)?.value, email);
  // Without the server's list the page still uploads from this browser.
  const server = await readQueue().catch(() => null);
  const kept = server ? together(mine, server.link) : mine;
  const n = (k: string) => Math.min(Number(q[k]) || 0, 999);
  return (
    <Uploader
      channels={kept.channels.map((c) => ({ id: c.id, title: c.title, held: heldChannel(m, c.id), waiting: server?.items.filter((i) => i.channel === c.id && (!i.videoId || i.go)).length ?? 0 }))}
      saved={mine.clients.length > 0}
      redirect={youtubeRedirectUri()}
      problem={typeof q.problem === "string" ? q.problem : undefined}
      chosen={typeof q.channel === "string" ? q.channel : undefined}
      picked={q.from !== "drive" ? undefined : q.problem ? "problem" : { added: n("added"), again: n("again"), other: n("other") }}
      hours={{ from: m.controls.from, to: m.controls.to }}
    />
  );
}
