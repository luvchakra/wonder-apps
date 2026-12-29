import { dashboardConfig } from "@/lib/dashboard/config";
import { zonedDate } from "@/lib/dashboard/window";
import { readPlansOnce } from "@/lib/plans/store";
import { remindersDue } from "@/lib/plans/tickets";
import { ReminderAlerts } from "./reminder-alerts";

/** The reminders that are up today, for every dashboard page. The Tickets page says so when the tickets can't be read. */
export async function Reminders() {
  const today = zonedDate(new Date(), dashboardConfig.timeZone());
  const { plans } = await readPlansOnce();
  return <ReminderAlerts today={today} timeZone={dashboardConfig.timeZone()} tickets={remindersDue(plans.issues, today).map((t) => ({ id: t.id, version: t.version, title: t.title, app: t.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === t.app)?.name ?? t.app), remind: t.remind! }))} />;
}
