"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { categories } from "@/content/ads";
import { SHOW_ALL_TOOLS } from "./ToolFinder";

/** The tool categories in one line under the header: on the home page they jump, on a tool page they lead back. */
export function CategoryRibbon({ tool }: { tool?: string }) {
  const row = useRef<HTMLUListElement>(null);
  const current = tool ? categories.find((c) => c.rows.some((r) => r.tools.includes(tool)))?.id : undefined;
  useEffect(() => {
    const here = row.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row.current && here) row.current.scrollLeft = here.offsetLeft - (row.current.clientWidth - here.offsetWidth) / 2;
  }, [current]);
  return (
    <nav aria-label="Tool categories" className="ribbon">
      <ul ref={row} className="container">
        {categories.map((c) => (
          <li key={c.id}>
            <Link href={`/#${c.id}`} aria-current={c.id === current ? "true" : undefined} onClick={() => window.dispatchEvent(new Event(SHOW_ALL_TOOLS))}>
              {c.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
