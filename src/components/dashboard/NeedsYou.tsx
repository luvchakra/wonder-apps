import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ChatLink } from "./ChatLink";
import { activityChat, ticketChat } from "@/lib/dashboard/chat-links";
import { dashboardConfig } from "@/lib/dashboard/config";
import { zonedDate } from "@/lib/dashboard/window";
import type { AppTab } from "@/lib/dashboard/menu";
import { APPS } from "@/lib/marketing/schema";
import { readMarketingOnce } from "@/lib/marketing/store";
import { readPlansOnce } from "@/lib/plans/store";
import { summarize } from "@/lib/plans/ticket-summary";
import { ticketNumber } from "@/lib/plans/tickets";
import { marketingNeeds } from "./marketing/views";

export type Need = { key: string; title: string; href: string; tag?: string; chat?: string };
const SHOWN = 5;

/** One subject in a line: how many, the first of them, and the rest when it is opened. */
function Group({ label, list, all, problem }: { label: string; list: Need[]; all?: string; problem?: string }) {
  const line = "grid min-h-12 grid-cols-[5.5rem_minmax(0,1fr)_1rem] items-center gap-x-3 text-sm";
  if (problem || !list.length)
    return <div className={`${line} border-t`} style={{ borderColor: "var(--d-line)", color: "var(--d-ink-3)" }}><span className="text-xs">{label}</span><span>{problem ?? "Nothing right now"}</span></div>;
  return (
    <details className="group border-t" style={{ borderColor: "var(--d-line)" }}>
      <summary className={`${line} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <span className="text-xs" style={{ color: "var(--d-ink-3)" }}>{label}</span>
        <span className="flex min-w-0 gap-2"><span className="font-medium tabular-nums" style={{ color: "#ffd479" }}>{list.length}</span><span className="truncate" style={{ color: "var(--d-ink-2)" }}>{list[0].title}</span></span>
        <ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" style={{ color: "var(--d-ink-3)" }} aria-hidden />
      </summary>
      <ul className="pb-3">
        {list.slice(0, SHOWN).map((n) => (
          <li key={n.key} className="flex items-center gap-4">
            <Link href={n.href} className="block min-w-0 flex-1 py-2 text-sm underline-offset-2 hover:underline" style={{ color: "#fff" }}>{n.tag ? <span className="mr-2 text-xs" style={{ color: "var(--d-ink-3)" }}>{n.tag}</span> : null}{n.title}</Link>
            <ChatLink href={n.chat} about={n.title} short />
          </li>
        ))}
        {all && list.length > SHOWN ? <li><Link href={all} className="inline-block py-2 text-sm underline underline-offset-2" style={{ color: "var(--d-ink-2)" }}>See all {list.length}</Link></li> : null}
      </ul>
    </details>
  );
}

const Frame = ({ children }: { children: ReactNode }) => (
  <section aria-label="Needs you" className="dash-card px-5 pb-1 pt-4">
    <h2 className="mb-2 text-[15px] font-semibold" style={{ color: "#fff" }}>Needs you</h2>
    {children}
  </section>
);

/** Shown while the tickets and marketing are being read. */
export const NeedsYouWaiting = () => <Frame><p className="border-t py-3.5 text-sm" style={{ borderColor: "var(--d-line)", color: "var(--d-ink-3)" }}>Reading…</p></Frame>;

/** Everything that waits for the founder, first on every overview: all apps, or one. Something that couldn't be read says so, and never "nothing". */
export async function NeedsYou({ numbers, tab }: { numbers?: Need[] | null; tab?: AppTab }) {
  const [{ state, plans }, m] = await Promise.all([readPlansOnce(), readMarketingOnce()]);
  const unread = "Couldn't be read just now";
  const tickets = summarize(plans.issues.filter((t) => !tab || t.app === tab.plan), []).you.map((t) => ({ key: t.id, title: t.title, tag: ticketNumber(t.id), href: `/dashboard/tickets/${ticketNumber(t.id)}`, chat: ticketChat(t, plans.businesses) }));
  const marketing = marketingNeeds(m, zonedDate(new Date(), dashboardConfig.timeZone())).filter((a) => !tab || a.app === tab.marketing).map((a) => ({ key: a.id, title: a.ask || a.title, tag: tab ? undefined : APPS.find((x) => x.id === a.app)?.name, href: `/dashboard/marketing?app=${a.app}`, chat: activityChat(a, plans.businesses) }));
  return (
    <Frame>
      <Group label="Tickets" list={tickets} all={`/dashboard/tickets?${tab ? `app=${tab.plan}&` : ""}owner=you&status=active#list`} problem={state === "ok" ? undefined : unread} />
      {tab && !tab.modules.some((x) => x.label === "Marketing") ? null : <Group label="Marketing" list={marketing} all={`/dashboard/marketing${tab ? `?app=${tab.marketing}` : ""}`} problem={m.state === "ok" ? undefined : unread} />}
      {numbers === undefined ? null : <Group label="Numbers" list={numbers ?? []} problem={numbers ? undefined : unread} />}
    </Frame>
  );
}
