"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, MessageSquareText, Presentation, Printer, X } from "lucide-react";
import type { Drawn } from "@/lib/pitch/layout";
import { Slide, type Hexes } from "./Slide";

const round = "inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent";
const pill = "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors";
const line = { border: "1px solid var(--d-line)", color: "#fff" };

/**
 * The deck on the page. Next and Back, the arrow keys, a swipe, or a tap on either half of the
 * slide move through it; Present fills the screen. Where a browser can't go full screen, the
 * slide fills the window instead.
 */
export function Viewer({ name, slides, hex, pptx, print }: { name: string; slides: Drawn[]; hex: Hexes; pptx: string; print: string }) {
  const total = slides.length;
  const [n, setN] = useState(0);
  const [notes, setNotes] = useState(false);
  const [present, setPresent] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLOListElement>(null);
  const presentBtn = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const move = useCallback((d: number) => setN((i) => Math.min(total - 1, Math.max(0, i + d))), [total]);

  /** Controls fade while nobody touches anything, so the audience sees only the slide. */
  const wake = useCallback(() => {
    setQuiet(false);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setQuiet(true), 2500);
  }, []);

  const start = async () => {
    setPresent(true);
    wake();
    stage.current?.focus();
    try {
      await stage.current?.requestFullscreen({ navigationUI: "hide" });
      // Phones: turn the slide sideways. Not every browser allows it.
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    } catch {
      // The slide still fills the window.
    }
  };
  const stop = useCallback(() => {
    setPresent(false);
    clearTimeout(idle.current);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    presentBtn.current?.focus();
  }, []);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setPresent(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      clearTimeout(idle.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest("input, textarea, select, [contenteditable]")) return;
      const onControl = !!el.closest("a, button, summary");
      if (e.key === "ArrowRight" || e.key === "PageDown") move(1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") move(-1);
      else if (present && (e.key === " " || e.key === "Enter") && !onControl) move(1);
      else if (present && e.key === "Home") setN(0);
      else if (present && e.key === "End") setN(total - 1);
      else if (present && e.key === "Escape") stop();
      else if (present && e.key.toLowerCase() === "n") setNotes((x) => !x);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, present, stop, total]);

  // Keep the current thumbnail in view without moving the page.
  useEffect(() => {
    const list = strip.current;
    const item = list?.children[n] as HTMLElement | undefined;
    if (list && item) list.scrollTo({ left: item.offsetLeft - list.clientWidth / 2 + item.clientWidth / 2 });
  }, [n]);

  const s = slides[n];
  const hide = present && quiet;
  const note = (
    <p className="whitespace-pre-line text-[15px] leading-relaxed" style={{ color: "#e8e6de" }}>
      {s.notes || "No notes for this slide."}
    </p>
  );

  return (
    <section aria-label={`${name} deck`} className="dash-card overflow-hidden">
      <div
        ref={stage}
        tabIndex={-1}
        data-presenting={present || undefined}
        className={present ? "fixed inset-0 z-50 flex flex-col items-center justify-center bg-black outline-none" : "relative outline-none"}
        style={hide ? { cursor: "none" } : undefined}
        onPointerMove={present ? wake : undefined}
        onPointerDown={present ? wake : undefined}
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; swiped.current = false; }}
        onTouchEnd={(e) => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x;
          const dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            swiped.current = true;
            move(dx < 0 ? 1 : -1);
          }
        }}
      >
        <div
          className="relative select-none"
          style={{ width: present ? `min(100vw, calc((100dvh - ${notes ? "9rem" : "0px"}) * 1.7778))` : "100%" }}
          onClick={(e) => {
            if (swiped.current || (e.target as HTMLElement).closest("a")) return;
            const box = e.currentTarget.getBoundingClientRect();
            move(e.clientX - box.left < box.width * 0.35 ? -1 : 1);
          }}
        >
          <div aria-live="polite" aria-atomic="true">
            <span className="sr-only">{`Slide ${n + 1} of ${total}`}</span>
            <Slide slide={s} hex={hex} number={n + 1} />
          </div>
        </div>
        {present && notes ? <div className="h-36 w-full max-w-5xl overflow-y-auto px-6 py-4">{note}</div> : null}
        {present ? (
          <div className="absolute inset-x-0 bottom-3 flex justify-center transition-opacity duration-300 focus-within:!opacity-100 motion-reduce:transition-none" style={{ opacity: hide ? 0 : 1 }}>
            <div className="flex items-center gap-1 rounded-full bg-black/80 px-2 py-1 text-white ring-1 ring-white/20">
              <button type="button" className={round} onClick={() => move(-1)} disabled={n === 0} aria-label="Previous slide"><ChevronLeft className="size-5" /></button>
              <span className="min-w-14 text-center text-sm tabular-nums">{n + 1} / {total}</span>
              <button type="button" className={round} onClick={() => move(1)} disabled={n === total - 1} aria-label="Next slide"><ChevronRight className="size-5" /></button>
              <button type="button" className={round} onClick={() => setNotes((x) => !x)} aria-pressed={notes} aria-label="Speaker notes"><MessageSquareText className="size-5" /></button>
              <button type="button" className={round} onClick={stop} aria-label="Stop presenting"><X className="size-5" /></button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t p-3" style={{ borderColor: "var(--d-line)" }}>
        <button type="button" className={pill} style={line} onClick={() => move(-1)} disabled={n === 0}><ChevronLeft className="size-4" /> Back</button>
        <button type="button" className={pill} style={{ background: "#fff", color: "#0c0c0e" }} onClick={() => move(1)} disabled={n === total - 1}>Next <ChevronRight className="size-4" /></button>
        <span className="px-2 text-sm tabular-nums" style={{ color: "var(--d-ink-2)" }}>{n + 1} of {total}</span>
        <span className="hidden flex-1 sm:block" />
        <button type="button" className={pill} style={line} onClick={() => setNotes((x) => !x)} aria-pressed={notes}><MessageSquareText className="size-4" /> Notes</button>
        <button type="button" ref={presentBtn} className={pill} style={line} onClick={start}><Presentation className="size-4" /> Present</button>
        <a className={pill} style={line} href={print} target="_blank" rel="noopener"><Printer className="size-4" /> PDF</a>
        <a className={pill} style={line} href={pptx} download><Download className="size-4" /> PowerPoint</a>
      </div>
      {notes && !present ? <div className="border-t px-5 py-4" style={{ borderColor: "var(--d-line)" }}>{note}</div> : null}

      <ol ref={strip} aria-label="All slides" className="relative flex gap-2 overflow-x-auto border-t p-3" style={{ borderColor: "var(--d-line)" }}>
        {slides.map((x, i) => (
          <li key={i} className="w-32 shrink-0">
            <button type="button" onClick={() => setN(i)} aria-label={`Slide ${i + 1}: ${x.title}`} aria-current={i === n ? "true" : undefined} className="block w-full overflow-hidden rounded-md" style={{ outline: i === n ? "2px solid #fff" : "1px solid var(--d-line)", outlineOffset: i === n ? 1 : 0, opacity: i === n ? 1 : 0.7 }}>
              <span aria-hidden className="pointer-events-none block"><Slide slide={x} hex={hex} number={i + 1} flat /></span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
