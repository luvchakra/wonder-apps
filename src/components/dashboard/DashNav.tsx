"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChartColumn, ClipboardList, House, Megaphone, Settings, Ticket } from "lucide-react";
import { MENU, NUMBERS, whereIs } from "@/lib/dashboard/menu";

export type NavApp = { slug: string; name: string; color: string };

const ICON: Record<string, typeof House> = { Home: House, Tickets: Ticket, Apps: ChartColumn, Marketing: Megaphone, Plans: ClipboardList, Settings };
const tone = (on: boolean) => ({ background: on ? "rgba(255,255,255,0.09)" : "transparent", color: on ? "#fff" : "#c3c2b7" });

/** The chosen range stays while moving between the numbers, the chosen app while moving inside marketing. */
function useCarry() {
  const path = usePathname();
  const params = useSearchParams();
  const range = params.get("range") ?? "";
  const app = params.get("app") ?? "";
  const here = whereIs(path);
  const q = ["7d", "30d", "90d"].includes(range) ? `?range=${range}` : "";
  const a = path.startsWith("/dashboard/marketing") && /^[a-z]{2,20}$/.test(app) ? `?app=${app}` : "";
  const to = (href: string) => (href === "/dashboard" || whereIs(href)?.page?.href === NUMBERS ? `${href}${q}` : href.startsWith("/dashboard/marketing") ? `${href}${a}` : href);
  return { here, to };
}

/** A row that scrolls sideways on a phone and brings the open page into view. */
function Row({ label, className = "", style, current, children }: { label: string; className?: string; style?: React.CSSProperties; current?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = ref.current;
    const on = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 24;
  }, [current]);
  return <nav ref={ref} aria-label={label} className={`flex gap-1.5 overflow-x-auto ${className}`} style={style}>{children}</nav>;
}

/** Six entries: icons in one row on a phone, a sidebar on a computer. The open entry shows its pages. */
export function DashNav() {
  const { here, to } = useCarry();
  const pages = here?.section.pages ?? [];
  return (
    <>
      <nav aria-label="Dashboard" className="-mx-2 grid grid-cols-6 lg:mx-0 lg:flex lg:flex-col lg:gap-1">
        {MENU.map((s) => {
          const on = here?.section === s;
          const Icon = ICON[s.label];
          return (
            <div key={s.label} className="min-w-0">
              <Link
                href={to(s.href)}
                aria-current={on ? (pages.length ? "true" : "page") : undefined}
                className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] transition-colors lg:min-h-10 lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:text-sm"
                style={tone(on)}
              >
                <Icon className="size-[18px] lg:size-4" aria-hidden />
                {s.label}
              </Link>
              {on && pages.length ? (
                <ul className="mt-1 hidden gap-0.5 pl-6 lg:grid">
                  {pages.map((p) => (
                    <li key={p.href}>
                      <Link href={to(p.href)} aria-current={here?.page === p ? "page" : undefined} className="block rounded-lg px-3 py-1.5 text-sm transition-colors hover:text-white" style={{ color: here?.page === p ? "#fff" : "var(--d-ink-3)", fontWeight: here?.page === p ? 600 : 400 }}>{p.label}</Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </nav>
      {pages.length ? (
        <Row label={here!.section.label} current={here?.page?.href} className="mt-3 lg:hidden">
          {pages.map((p) => (
            <Link key={p.href} href={to(p.href)} aria-current={here?.page === p ? "page" : undefined} className="flex min-h-10 shrink-0 items-center rounded-full px-3.5 text-sm" style={{ background: here?.page === p ? "#fff" : "var(--d-card)", color: here?.page === p ? "#0c0c0e" : "var(--d-ink-2)" }}>{p.label}</Link>
          ))}
        </Row>
      ) : null}
    </>
  );
}

/** The switch at the top of a page that has companions: the apps' numbers, or the views of one menu entry. */
export function PageSwitch({ apps }: { apps: NavApp[] }) {
  const { here, to } = useCarry();
  const views = here?.page?.href === NUMBERS ? apps.map((a) => ({ href: `/dashboard/${a.slug}`, label: a.name, color: a.color })) : here?.page?.also?.map((v) => ({ ...v, color: "" }));
  if (!views) return null;
  return (
    <Row label={here!.page!.label} current={here?.href} className="mb-5 border-b" style={{ borderColor: "var(--d-line)" }}>
      {views.map((v) => {
        const on = here?.href === v.href;
        return (
          <Link key={v.href} href={to(v.href)} aria-current={on ? "page" : undefined} className="flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-2 text-sm" style={{ borderColor: on ? "#fff" : "transparent", color: on ? "#fff" : "var(--d-ink-2)" }}>
            {v.color ? <span className="size-2 rounded-full" style={{ background: v.color }} aria-hidden /> : null}
            {v.label}
          </Link>
        );
      })}
    </Row>
  );
}
