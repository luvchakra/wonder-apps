import Link from "next/link";
import { zoned } from "@/components/dashboard/releases/time";
import { dashboardConfig } from "@/lib/dashboard/config";
import type { AppTab } from "@/lib/dashboard/menu";
import { zonedDate } from "@/lib/dashboard/window";
import { channelRows } from "@/lib/marketing/channels";
import { readMarketingOnce } from "@/lib/marketing/store";
import { day } from "@/lib/plans/items";
import { readPlansOnce } from "@/lib/plans/store";
import { summarize } from "@/lib/plans/ticket-summary";
import { appView, versionName, type AppId } from "@/lib/releases/model";
import { readReleasesOnce } from "@/lib/releases/store";

const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Where one app stands, one tile for each of its modules, and each opens its module. */
export async function AppGlance({ tab }: { tab: AppTab }) {
  const [plans, releases, m] = await Promise.all([readPlansOnce(), readReleasesOnce(), readMarketingOnce()]);
  const timeZone = dashboardConfig.timeZone();
  const today = zonedDate(new Date(), timeZone);
  const clock = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone });
  const unread = { value: "—", sub: "Couldn't be read" };
  const n = summarize(plans.plans.issues.filter((t) => t.app === tab.plan), []);
  const live = appView(releases.changes, tab.plan as AppId).live;
  const plan = plans.plans.businesses.find((b) => b.id === tab.plan)?.golive;
  const next = [[plan?.safe, "Safe to use"], [plan?.charge, "Can charge"]].find(([d]) => d && d >= today) as [string, string] | undefined;
  const rows = channelRows(m.activities.filter((a) => a.app === tab.marketing), m.accounts.filter((a) => a.app === tab.marketing), [], today, clock);
  const post = rows.flatMap((r) => (r.next ? [r.next] : [])).sort((a, b) => `${a.day}${a.time}`.localeCompare(`${b.day}${b.time}`))[0];
  const all: Record<string, { value: string; sub: string }> = {
    Tickets: plans.state === "ok" ? { value: `${n.open} open`, sub: `${n.total.doing} in progress, ${n.critical.length} critical` } : unread,
    Releases: releases.state !== "ok" ? unread : live ? { value: `${versionName(live)} live`, sub: zoned(live.liveAt ?? live.updatedAt, timeZone) } : { value: "—", sub: "No version yet" },
    Marketing: m.state !== "ok" ? unread : post ? { value: `${post.day === today ? "Today" : shortDay(post.day)}${post.time ? `, ${post.time}` : ""}`, sub: "Next post" } : { value: "—", sub: "No post has a date" },
    Plan: plans.state !== "ok" ? unread : next ? { value: day(next[0]), sub: next[1] } : { value: "—", sub: "No date ahead" },
  };
  return (
    <nav aria-label="At a glance" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {tab.modules.filter((x) => all[x.label]).map((x) => (
        <Link key={x.label} href={x.views[0].href} className="dash-card block px-4 py-3.5 transition-colors hover:bg-white/5">
          <span className="block text-xs" style={{ color: "var(--d-ink-3)" }}>{x.label}</span>
          <span className="mt-1 block text-lg font-semibold leading-tight tabular-nums" style={{ color: "#fff" }}>{all[x.label].value}</span>
          <span className="mt-0.5 block text-xs" style={{ color: "var(--d-ink-2)" }}>{all[x.label].sub}</span>
        </Link>
      ))}
    </nav>
  );
}
