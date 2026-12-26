"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BarChart3, Briefcase, ChevronDown, ClipboardList, Hammer, LayoutDashboard, Mail, Megaphone, Plug, Presentation, Ticket, Workflow } from "lucide-react";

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

/**
 * Sidebar on desktop, a scrolling pill row on phones. The product pages sit under "Dashboards": indented
 * below it in the sidebar, a second pill row on phones. The chosen range carries across pages that use it.
 */
export function DashNav({ apps }: { apps: NavApp[] }) {
  const path = usePathname();
  const range = useSearchParams().get("range");
  const [open, setOpen] = useState(true);
  const id = useId();
  const q = range && ["7d", "30d", "90d"].includes(range) ? `?range=${range}` : "";
  const overview: NavLink = { href: `/dashboard${q}`, label: "Overview", icon: <BarChart3 className="size-4" />, active: path === "/dashboard" };
  const products: NavLink[] = apps.map((a) => ({
    href: `/dashboard/${a.slug}${q}`,
    label: a.name,
    icon: <span className="size-2.5 rounded-full" style={{ background: a.color }} />,
    active: path === `/dashboard/${a.slug}`,
  }));
  const links: NavLink[] = [
    { href: "/dashboard/plans", label: "Plans", icon: <ClipboardList className="size-4" />, active: path.startsWith("/dashboard/plans") },
    { href: "/dashboard/tickets", label: "Tickets", icon: <Ticket className="size-4" />, active: path.startsWith("/dashboard/tickets") },
    { href: "/dashboard/cicd", label: "CI/CD", icon: <Workflow className="size-4" />, active: path.startsWith("/dashboard/cicd") },
    { href: "/dashboard/pitch", label: "Pitch decks", icon: <Presentation className="size-4" />, active: path.startsWith("/dashboard/pitch") },
    { href: "/dashboard/connections", label: "Connections", icon: <Plug className="size-4" />, active: path === "/dashboard/connections" },
    { href: "/dashboard/development", label: "Development", icon: <Hammer className="size-4" />, active: path.startsWith("/dashboard/development") },
    { href: "/dashboard/newsletter", label: "Newsletter", icon: <Mail className="size-4" />, active: path === "/dashboard/newsletter" },
    { href: "/dashboard/promotions", label: "Promotions", icon: <Megaphone className="size-4" />, active: path === "/dashboard/promotions" },
    { href: "/dashboard/careers", label: "Careers", icon: <Briefcase className="size-4" />, active: path === "/dashboard/careers" },
  ];
  return (
    <nav aria-label="Dashboard">
      <div className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        <Item link={overview} />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-side ${id}-row`}
          onClick={() => setOpen(!open)}
          className={`${item} shrink-0 cursor-pointer whitespace-nowrap`}
          style={tone(!open && products.some((p) => p.active))}
        >
          <LayoutDashboard className="size-4" aria-hidden />
          Dashboards
          <ChevronDown className={`size-4 lg:ml-auto ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        <div id={`${id}-side`} role="group" aria-label="Dashboards" className={open ? "hidden flex-col gap-1 pl-4 lg:flex" : "hidden"}>
          {products.map((l) => <Item key={l.href} link={l} />)}
        </div>
        {links.map((l) => <Item key={l.href} link={l} />)}
      </div>
      <div id={`${id}-row`} role="group" aria-label="Dashboards" className={open ? "mt-1 flex gap-1.5 overflow-x-auto pb-1 lg:hidden" : "hidden"}>
        {products.map((l) => <Item key={l.href} link={l} />)}
      </div>
    </nav>
  );
}
