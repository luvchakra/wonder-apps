import { addDays } from "@/lib/dashboard/window";
import { partsWithin } from "./calendar";
import { BANKED, PLACES, UNLIMITED, type Account, type Activity, type Controls } from "./schema";

type Item = Activity & { id: string };
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
const order = (a: Item, b: Item) => `${a.day} ${a.time || "99"} ${a.id}`.localeCompare(`${b.day} ${b.time || "99"} ${b.id}`);

/** Monday of that week. */
export const weekStart = (ymd: string) => addDays(ymd, -((weekday(ymd) + 6) % 7));

/**
 * Why an activity may not go out under today's rules; empty when it may. Whoever posts (a person or
 * Claude) checks this first. Items earlier in the day or week use up the limit first; done ones and the parts of a running series always count. Email and websites have no channel, so `acc` is null there: the pause,
 * approval, hours and days still hold them. While a channel is building a bank of videos nothing has a limit, and its videos are held only by the pause, its own switch and the approval.
 */
export function heldBy(a: Item, c: Controls, acc: Account | null, all: Item[]): string[] {
  if (a.status === "done" || a.status === "skipped" || a.status === "running") return [];
  const why: string[] = [];
  if (c.paused) why.push("All marketing is paused");
  if (acc && acc.mode !== "on") why.push(`${PLACES[a.platform]} is ${acc.mode} for this app`);
  if (a.status === "idea") why.push("Still an idea");
  else if (a.making) why.push("The video isn't finished yet");
  else if (c.approval && a.status !== "approved") why.push("Waiting for your approval");
  if (!a.day && a.status !== "idea") why.push("It has no date yet");
  if (!a.day || (acc?.bank && BANKED.has(a.kind)) || UNLIMITED.has(a.kind)) return why;
  if (!c.days.includes(weekday(a.day))) why.push(`${DAY[weekday(a.day)]} isn't a posting day`);
  if (a.time && (a.time < c.from || a.time > c.to)) why.push(`Outside ${c.from} to ${c.to}`);
  if (!acc || acc.bank) return why;
  const rivals = all.filter((x) => x.id !== a.id && x.app === a.app && x.platform === a.platform && !UNLIMITED.has(x.kind) && x.day && (x.status === "done" || ((x.status === "planned" || x.status === "approved") && order(x, a) < 0)));
  if (rivals.filter((x) => x.day === a.day).length + partsWithin(all, a.app, a.platform, (d) => d === a.day) >= acc.perDay) why.push(`Over the limit of ${acc.perDay} a day`);
  const week = weekStart(a.day);
  if (rivals.filter((x) => weekStart(x.day) === week).length + partsWithin(all, a.app, a.platform, (d) => weekStart(d) === week) >= acc.perWeek) why.push(`Over the limit of ${acc.perWeek} a week`);
  return why;
}
