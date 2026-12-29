"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { btn, field, fieldStyle, outline } from "@/components/dashboard/plans/client";
import { pageAt, sizeFrom, SIZES } from "@/lib/marketing/pages";
import { ink2 } from "./upload-parts";

const KEY = "upload-timetable-per-page";
const remembered = () => { try { return sizeFrom(window.localStorage.getItem(KEY)); } catch { return sizeFrom(null); } };
const remember = (n: number) => { try { window.localStorage.setItem(KEY, String(n)); } catch { /* storage is blocked: it holds until the page is closed */ } };

/**
 * The planned videos under their days, one page at a time. The other pages' videos stay in place but hidden, so changes
 * someone is typing aren't lost when the page is turned or the list moves up by itself. Only shown once the list has
 * been read, so never on the server.
 */
export function PagedDays<T extends { id: string }>({ days, video }: { days: [string, T[]][]; video: (r: T, hidden: boolean) => ReactNode }) {
  const [size, setSize] = useState(remembered);
  const [at, setAt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const select = useId();
  const all = days.flatMap(([, rows]) => rows);
  const p = pageAt(all.length, size, at);
  if (p.at !== at) setAt(p.at);
  const shown = new Set(all.slice(p.start, p.end).map((r) => r.id));
  const where = `${p.start + 1} to ${p.end} of ${all.length}`;
  const page = `Page ${p.page} of ${p.pages}`;

  function turn(to: number) {
    flushSync(() => setAt(to));
    // The pressed button may be off now, so the keyboard goes on from the top of the list.
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }
  function resize(n: number) {
    remember(n);
    flushSync(() => setSize(n));
    document.getElementById(`planned-${all[p.at]?.id}`)?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  return (
    <div ref={top} tabIndex={-1} role="group" aria-label="Planned videos" className="scroll-mt-4 outline-none">
      {all.length > SIZES[0] ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <label htmlFor={select}>Videos per page</label>
            <select id={select} value={size} onChange={(e) => resize(Number(e.target.value))} className={`${field} min-h-11 !w-auto`} style={fieldStyle}>{SIZES.map((n) => <option key={n}>{n}</option>)}</select>
          </div>
          <p role="status" className="tabular-nums" style={ink2}>{where}{p.pages > 1 ? ` · ${page}` : ""}</p>
        </div>
      ) : null}
      {days.map(([day, rows]) => (
        <div key={day} hidden={!rows.some((r) => shown.has(r.id))} className="mt-5">
          <h3 className="mb-2 text-sm font-medium" style={ink2}>{day}</h3>
          <ul>{rows.map((r) => video(r, !shown.has(r.id)))}</ul>
        </div>
      ))}
      {p.pages > 1 ? (
        <nav aria-label="Pages of the timetable" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <button type="button" className={`${btn} !min-h-11`} style={outline} disabled={p.page === 1} onClick={() => turn(p.start - size)}>Previous</button>
          <span className="order-first w-full text-center tabular-nums sm:order-none sm:w-auto" style={ink2}>{where} · {page}</span>
          <button type="button" className={`${btn} !min-h-11`} style={outline} disabled={p.page === p.pages} onClick={() => turn(p.start + size)}>Next</button>
        </nav>
      ) : null}
    </div>
  );
}
