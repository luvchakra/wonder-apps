"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import Link from "@/components/QuietLink";
import { categories } from "@/content/ads";
import { SHOW_ALL_TOOLS } from "./ToolFinder";

/**
 * The tool categories as a row of pills under the header: on the home page they jump, on a tool page they
 * lead back. Phones hide their own scroll bar, so the row draws one whenever there is more to see.
 */
export function CategoryRibbon({ tool }: { tool?: string }) {
  const row = useRef<HTMLUListElement>(null);
  const current = tool ? categories.find((c) => c.rows.some((r) => r.tools.includes(tool)))?.id : undefined;
  useEffect(() => {
    const here = row.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row.current && here) row.current.scrollLeft = here.offsetLeft - (row.current.clientWidth - here.offsetWidth) / 2;
  }, [current]);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ul = row.current!;
    const bar = track.current!;
    const draw = () => {
      const shown = ul.clientWidth / ul.scrollWidth;
      bar.toggleAttribute("data-on", ul.scrollWidth - ul.clientWidth > 1);
      bar.style.setProperty("--size", `${shown * 100}%`);
      bar.style.setProperty("--at", `${(ul.scrollLeft / ul.scrollWidth) * 100}%`);
    };
    draw();
    ul.addEventListener("scroll", draw, { passive: true });
    const watch = new ResizeObserver(draw);
    watch.observe(ul);
    return () => {
      ul.removeEventListener("scroll", draw);
      watch.disconnect();
    };
  }, []);
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const ul = row.current!;
    const box = e.currentTarget.getBoundingClientRect();
    ul.scrollLeft = ((e.clientX - box.left) / box.width) * ul.scrollWidth - ul.clientWidth / 2;
  };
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
      <div className="container">
        <div ref={track} className="ribbon-bar" onPointerDown={drag} onPointerMove={drag} aria-hidden />
      </div>
    </nav>
  );
}
