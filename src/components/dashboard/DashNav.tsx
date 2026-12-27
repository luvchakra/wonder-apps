"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BarChart3, Briefcase, CalendarDays, Camera, ChartLine, ChevronDown, ClipboardList, Hammer, Inbox, LayoutDashboard, Mail, Map, Megaphone, Plug, Presentation, SlidersHorizontal, SquarePlay, Ticket, UserPlus, Workflow } from "lucide-react";

export type NavApp = { slug: string; name: string; color: string };

const item = "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors";

type NavLink = { href: string; label: string; icon: React.ReactNode; active: boolean };

const tone = (active: boolean) => ({ background: active ? "rgba(255,255,255,0.09)" : "transparent", color: active ? "#fff" : "#c3c2b7" });

function Item({ link }: { link: NavLink }) {
  return (
    <Link href={link.href} aria-current={link.active ? "page" : undefined} className={`${item} shrink-0 whitespace-nowrap`} style={tone(link.active)}>
      <span className="grid size-4 place-items-center" aria-hidden>{link.icon}</span>
      {link.label}
    </Link>
  );
}

type Section = { name: string; icon: React.ReactNode; links: NavLink[]; startsOpen: boolean };

/** A heading that folds its pages away: indented below it in the sidebar, a second pill row on phones. */
function useSection({ name, icon, links, startsOpen }: Section) {
  // Until it is pressed, a section follows the page: opening one of its pages shows it.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? startsOpen;
  const id = useId();
  return {
    head: (
      <>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-side ${id}-row`}
          onClick={() => setChosen(!open)}
          className={`${item} shrink-0 cursor-pointer whitespace-nowrap`}
          style={tone(!open && links.some((l) => l.active))}
        >
          {icon}
          {name}
          <ChevronDown className={`size-4 lg:ml-auto ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <div id={`${id}-side`} role="group" aria-label={name} className={open ? "hidden flex-col gap-1 pl-4 lg:flex" : "hidden"}>
          {links.map((l) => <Item key={l.href} link={l} />)}
        </div>
      </>
    ),
    row: (
      <div id={`${id}-row`} role="group" aria-label={name} className={open ? "mt-1 flex gap-1.5 overflow-x-auto pb-1 lg:hidden" : "hidden"}>
        {links.map((l) => <Item key={l.href} link={l} />)}
      </div>
    ),
  };
}

const MARKETING = [
  ["/dashboard/marketing", "Marketing overview", Megaphone],
  ["/dashboard/marketing/plan", "Marketing plan", Map],
  ["/dashboard/marketing/youtube", "YouTube", SquarePlay],
  ["/dashboard/marketing/instagram", "Instagram", Camera],
  ["/dashboard/promotions", "Promotions", Mail],
  ["/dashboard/marketing/activities", "Activities", CalendarDays],
  ["/dashboard/marketing/analysis", "Analysis", ChartLine],
  ["/dashboard/marketing/members", "New members", UserPlus],
  ["/dashboard/marketing/controls", "Controls", SlidersHorizontal],
] as const;

/**
 * Sidebar on desktop, a scrolling pill row on phones, with the product pages under "Dashboards" and the
 * marketing pages under "Marketing". The chosen range carries across the product pages, the chosen app across marketing.
 */
export function DashNav({ apps }: { apps: NavApp[] }) {
  const path = usePathname();
  const params = useSearchParams();
  const range = params.get("range");
  const app = params.get("app");
  const q = range && ["7d", "30d", "90d"].includes(range) ? `?range=${range}` : "";
  const inMarketing = path.startsWith("/dashboard/marketing");
  const marketingOpen = inMarketing || path === "/dashboard/promotions";
  const a = inMarketing && app && /^[a-z]{2,20}$/.test(app) ? `?app=${app}` : "";
  const overview: NavLink = { href: `/dashboard${q}`, label: "Overview", icon: <BarChart3 className="size-4" />, active: path === "/dashboard" };
  const products = useSection({
    name: "Dashboards",
    icon: <LayoutDashboard className="size-4" aria-hidden />,
    startsOpen: !marketingOpen,
    links: apps.map((p) => ({
      href: `/dashboard/${p.slug}${q}`,
      label: p.name,
      icon: <span className="size-2.5 rounded-full" style={{ background: p.color }} />,
      active: path === `/dashboard/${p.slug}`,
    })),
  });
  const marketing = useSection({
    name: "Marketing",
    icon: <Megaphone className="size-4" aria-hidden />,
    startsOpen: marketingOpen,
    links: MARKETING.map(([href, label, Icon]) => ({ href: `${href}${a}`, label, icon: <Icon className="size-4" />, active: path === href })),
  });
  const links: NavLink[] = [
    { href: "/dashboard/plans", label: "Plans", icon: <ClipboardList className="size-4" />, active: path.startsWith("/dashboard/plans") },
    { href: "/dashboard/tickets", label: "Tickets", icon: <Ticket className="size-4" />, active: path.startsWith("/dashboard/tickets") },
    { href: "/dashboard/cicd", label: "CI/CD", icon: <Workflow className="size-4" />, active: path.startsWith("/dashboard/cicd") },
    { href: "/dashboard/pitch", label: "Pitch decks", icon: <Presentation className="size-4" />, active: path.startsWith("/dashboard/pitch") },
    { href: "/dashboard/connections", label: "Connections", icon: <Plug className="size-4" />, active: path === "/dashboard/connections" },
    { href: "/dashboard/emails", label: "Emails", icon: <Inbox className="size-4" />, active: path === "/dashboard/emails" },
    { href: "/dashboard/development", label: "Development", icon: <Hammer className="size-4" />, active: path.startsWith("/dashboard/development") },
    { href: "/dashboard/newsletter", label: "Newsletter", icon: <Mail className="size-4" />, active: path === "/dashboard/newsletter" },
    { href: "/dashboard/careers", label: "Careers", icon: <Briefcase className="size-4" />, active: path === "/dashboard/careers" },
  ];
  return (
    <nav aria-label="Dashboard">
      <div className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        <Item link={overview} />
        {products.head}
        {marketing.head}
        {links.map((l) => <Item key={l.href} link={l} />)}
      </div>
      {products.row}
      {marketing.row}
    </nav>
  );
}
