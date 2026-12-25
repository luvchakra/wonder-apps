"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { btn, outline, soft, useSave } from "@/components/dashboard/plans/client";
import { zonedDate } from "@/lib/dashboard/window";
import { ticketNumber } from "@/lib/plans/tickets";
import { day } from "./client";

type Due = { id: string; version: number; title: string; remind: string };

export function ReminderAlerts({ tickets, today, timeZone }: { tickets: Due[]; today: string; timeZone: string }) {
  const router = useRouter();
  // The layout stays as it is between pages, so a tab left open overnight asks again when it is looked at.
  useEffect(() => {
    const check = () => document.visibilityState === "visible" && zonedDate(new Date(), timeZone) !== today && router.refresh();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [router, today, timeZone]);
  if (!tickets.length) return null;
  return (
    <section aria-label="Reminders" className="dash-card mb-6 px-4 py-2 sm:px-5">
      <ul>
        {tickets.map((t) => <Alert key={t.id} t={t} />)}
      </ul>
    </section>
  );
}

function Alert({ t }: { t: Due }) {
  const { busy, save, note } = useSave();
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t py-2 text-sm first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
      <Bell className="size-4 shrink-0" style={{ color: "#fab219" }} aria-hidden />
      <span className="min-w-0 flex-1 basis-40">
        <Link href={`/dashboard/tickets/${ticketNumber(t.id)}`} className="font-medium underline-offset-2 hover:underline" style={{ color: "#fff" }}>
          <span className="tabular-nums">{ticketNumber(t.id)}</span> {t.title}
        </Link>
        <span className="block text-xs" style={soft}>Reminder for {day(t.remind)}</span>
      </span>
      {note}
      <button type="button" className={btn} style={outline} disabled={busy} aria-label={`Dismiss the reminder for ${ticketNumber(t.id)}`} onClick={() => void save({ collection: "issues", id: t.id, version: t.version, patch: { remind: "" } }, "Dismissed.")}>Dismiss</button>
    </li>
  );
}
