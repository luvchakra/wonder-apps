"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { TABS, whereIs, type Tab } from "@/lib/dashboard/menu";

/** Where the page is, and links that keep the chosen range between the overviews. */
function useHere() {
  const path = usePathname();
  const params = useSearchParams();
  const range = params.get("range") ?? "";
  const here = whereIs(path, params.get("app"));
  const q = ["7d", "30d", "90d"].includes(range) ? `?range=${range}` : "";
  const overviews = TABS.map((t) => t.modules[0].views[0].href);
  const to = (href: string) => (overviews.includes(href) || href === "/dashboard/wonderapps" ? `${href}${q}` : href);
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
  return <nav ref={ref} aria-label={label} className={`flex overflow-x-auto [scrollbar-width:none] ${className}`} style={style}>{children}</nav>;
}

const Mark = ({ tab }: { tab: Tab }) => <Image src={tab.mark} alt="" width={22} height={22} unoptimized className="size-[22px] shrink-0 object-contain" />;

/** Shared and the apps: marks in one row on a phone, a sidebar on a computer. The open tab shows its modules. */
export function DashNav() {
  const { here, to } = useHere();
  return (
    <>
      <nav aria-label="Dashboard" className="-mx-2 grid grid-cols-7 lg:mx-0 lg:flex lg:flex-col lg:gap-1">
        {TABS.map((t) => {
          const on = here.tab === t;
          return (
            <div key={t.key} className="min-w-0">
              <Link
                href={to(t.modules[0].views[0].href)}
                aria-label={t.name}
                aria-current={on ? "true" : undefined}
                className="flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl text-[11px] transition-colors lg:min-h-10 lg:flex-row lg:justify-start lg:gap-2.5 lg:px-3 lg:text-sm"
                style={{ background: on ? "rgba(255,255,255,0.11)" : "transparent", color: on ? "#fff" : "#c3c2b7" }}
              >
                <Mark tab={t} />
                <span className="lg:hidden">{t.short}</span>
                <span className="hidden lg:inline">{t.name}</span>
              </Link>
              {on ? (
                <ul className="mt-1 hidden gap-0.5 pl-8 lg:grid">
                  {t.modules.map((m) => (
                    <li key={m.label}>
                      <Link href={to(m.views[0].href)} aria-current={here.module === m ? "page" : undefined} className="block rounded-lg px-3 py-1.5 text-sm transition-colors hover:text-white" style={{ color: here.module === m ? "#fff" : "var(--d-ink-3)", fontWeight: here.module === m ? 600 : 400 }}>{m.label}</Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </nav>
      <Row label={`${here.tab.name} modules`} current={`${here.tab.key} ${here.module?.label}`} className="-mx-2 mt-2 lg:hidden">
        {here.tab.modules.map((m) => (
          <Link key={m.label} href={to(m.views[0].href)} aria-current={here.module === m ? "page" : undefined} className="flex min-h-10 shrink-0 items-center rounded-full px-[7px] text-[13px] aria-[current]:px-3" style={{ background: here.module === m ? "#fff" : "transparent", color: here.module === m ? "#0c0c0e" : "var(--d-ink-2)" }}>{m.label}</Link>
        ))}
      </Row>
    </>
  );
}

/** The views of the open module, on the page itself. */
export function PageSwitch() {
  const { here, to } = useHere();
  if (!here.module || here.module.views.length < 2) return null;
  return (
    <Row label={here.module.label} current={here.view?.href} className="mb-5 gap-4 border-b" style={{ borderColor: "var(--d-line)" }}>
      {here.module.views.map((v) => {
        const on = here.view === v;
        return <Link key={v.href} href={to(v.href)} aria-current={on ? "page" : undefined} className="-mb-px flex min-h-11 shrink-0 items-center border-b-2 text-sm" style={{ borderColor: on ? "#fff" : "transparent", color: on ? "#fff" : "var(--d-ink-2)" }}>{v.label}</Link>;
      })}
    </Row>
  );
}
