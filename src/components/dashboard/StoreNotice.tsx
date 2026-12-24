import { AlertTriangle, DatabaseZap } from "lucide-react";
import type { AppSnapshot } from "@/lib/dashboard/types";
import { isStale } from "@/lib/dashboard/freshness";

/** "18 Oct, 09:12" in the dashboard's time zone. */
export function asOfLabel(iso: string | null, tz: string): string {
  if (!iso) return "never";
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/**
 * Shown above numbers that are older than they should be: the newest attempt couldn't reach the
 * product, or no collection has succeeded for over a day.
 */
export function StaleNotice({ name, snap, tz }: { name: string; snap: AppSnapshot; tz: string }) {
  if (!isStale(snap)) return null;
  return (
    <p role="status" className="flex items-start gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: "rgba(230,103,103,0.1)", color: "#f1c3c3" }}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: "#e66767" }} aria-hidden />
      <span>
        <strong style={{ color: "#fff" }}>{name}: these are not today&apos;s latest numbers.</strong>{" "}
        {snap.failed ? `Its database couldn't be reached on ${asOfLabel(snap.failed.at, tz)}. ` : "Nothing newer has been collected. "}
        They were last read on {asOfLabel(snap.fetchedAt, tz)}; any day after that is missing, not zero.
      </span>
    </p>
  );
}

/** Shown instead of numbers when nothing has been collected and stored yet. */
export function NoStoredData({ state, error }: { state: "ok" | "empty" | "no_key" | "error"; error?: string }) {
  const why =
    state === "no_key"
      ? "This deployment has no PROGRESS_WRITE_KEY, so it can't read the stored numbers."
      : state === "error"
        ? `The stored numbers couldn't be read (${error ?? "database error"}).`
        : "Nothing has been collected yet for this period.";
  return (
    <section className="dash-card flex items-start gap-4 p-6" aria-live="polite">
      <DatabaseZap className="mt-0.5 size-5 shrink-0" style={{ color: "#c3c2b7" }} aria-hidden />
      <div>
        <h2 className="text-[15px] font-semibold" style={{ color: "#fff" }}>No numbers to show yet</h2>
        <p className="mt-1 max-w-xl text-sm leading-relaxed" style={{ color: "#c3c2b7" }}>
          {why} Numbers are collected from each product every few hours; press <strong>Refresh</strong> at the top to collect them now.
        </p>
      </div>
    </section>
  );
}
