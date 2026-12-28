import { Card } from "@/components/dashboard/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { dashboardConfig } from "@/lib/dashboard/config";
import { zonedDate } from "@/lib/dashboard/window";
import { APPS, isApp } from "@/lib/marketing/schema";
import { readMarketing, type Marketing } from "@/lib/marketing/store";
import { readSends } from "@/lib/promotions/store";
import { calendarChoice } from "./calendar";
import { Members } from "./members";
import { Activities, Analysis, analysisDays, AppPills, Channel, ControlsView, Overview, PlanView } from "./views";

export const VIEWS = {
  overview: { title: "Marketing" },
  plan: { title: "Plan" },
  youtube: { title: "YouTube" },
  instagram: { title: "Instagram" },
  activities: { title: "Activities" },
  analysis: { title: "Reach" },
  members: { title: "New members" },
  controls: { title: "Rules" },
} as const;
export type View = keyof typeof VIEWS;

const PROBLEM: Record<Exclude<Marketing["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Marketing isn't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  not_set_up: { title: "The storage for marketing isn't set up yet", hint: "Run supabase/migrations/0018_marketing.sql in the WonderApps database, then reload this page." },
  error: { title: "Marketing couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

type Search = Promise<Record<string, string | string[] | undefined>>;

/** One frame for the Marketing pages: heading, app choice and what is wrong, if anything. */
export async function MarketingPage({ view, searchParams }: { view: View; searchParams: Search }) {
  const q = await searchParams;
  const [m, sends] = await Promise.all([readMarketing(), view === "overview" ? readSends() : null]);
  const today = zonedDate(new Date(), dashboardConfig.timeZone());
  const chosen = isApp(q.app) ? q.app : null;
  // Without a choice, start where there is something to see.
  const app = chosen ?? (view === "members" ? m.members.find((x) => x.rows.length)?.app : undefined) ?? m.accounts.find((a) => a.url && (view === "analysis" || a.platform === view))?.app ?? APPS[0].id;
  const base = `/dashboard/marketing/${view}`;
  const days = analysisDays(typeof q.days === "string" ? q.days : undefined);
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title={VIEWS[view].title} />
      {m.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{m.unreadable} saved {m.unreadable === 1 ? "record" : "records"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {m.state !== "ok" ? <Card title={PROBLEM[m.state].title} hint={PROBLEM[m.state].hint}>{null}</Card> : (
        <>
          {m.controls.paused && view !== "controls" ? <p role="status" className="text-sm" style={{ color: "#ffd479" }}>All marketing is paused. Resume it under Plan and rules.</p> : null}
          {view === "overview" || view === "plan" || view === "controls" ? null : <AppPills base={base} current={view === "activities" ? chosen : app} all={view === "activities"} extra={view === "analysis" || view === "members" ? `&days=${days}` : ""} />}
          {view === "overview" ? <Overview m={m} today={today} sends={sends} calendar={calendarChoice(q, today)} />
            : view === "plan" ? <PlanView m={m} />
            : view === "controls" ? <ControlsView m={m} />
            : view === "activities" ? <Activities m={m} app={chosen} today={today} />
            : view === "analysis" ? <Analysis m={m} app={app} today={today} days={days} />
            : view === "members" ? <Members m={m} app={app} today={today} days={days} />
            : <Channel m={m} app={app} today={today} platform={view} />}
        </>
      )}
    </div>
  );
}
