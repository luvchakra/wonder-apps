import { addDays } from "@/lib/dashboard/window";
import { UNLIMITED, type AppId, type Kind, type Place, type Platform } from "./schema";
import { weekStart } from "./rules";
import type { Day, StoredActivity, StoredPost } from "./store";

/** What the Analysis page shows, worked out from stored rows only. "Not known" stays null. */
const of = <T extends { app: AppId; platform: Place }>(l: T[], app: AppId, p: Place) => l.filter((x) => x.app === app && x.platform === p);
type Measure = "followers" | "views";

/** One value per day: the last reading carried forward, gaps before the first. Only rows read the same way as the latest are compared. */
export function trend(days: Day[], app: AppId, p: Platform, range: string[], m: Measure): (number | null)[] {
  const all = of(days, app, p).sort((a, b) => a.day.localeCompare(b.day));
  const source = all.at(-1)?.data.source;
  const rows = all.filter((d) => d.data.source === source);
  return range.map((day) => rows.findLast((d) => d.day <= day)?.data[m] ?? null);
}

/** Growth inside the range; null with fewer than two days to compare. */
export function growth(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v != null);
  return known.length > 1 ? known[known.length - 1] - known[0] : null;
}

export const totals = (days: Day[], app: AppId, p: Platform) => of(days, app, p).sort((a, b) => a.day.localeCompare(b.day)).at(-1) ?? null;

const isMarketing = (a: StoredActivity) => !UNLIMITED.has(a.kind);

/** Activities per week, Monday to Sunday, for the last `weeks` weeks and the next two. */
export function weekly(list: StoredActivity[], today: string, weeks: number) {
  const first = addDays(weekStart(today), -7 * (weeks - 1));
  return Array.from({ length: weeks + 2 }, (_, i) => {
    const week = addDays(first, 7 * i);
    const l = list.filter((a) => a.day && weekStart(a.day) === week);
    return { week, done: l.filter((a) => a.status === "done").length, planned: l.filter((a) => a.status === "planned" || a.status === "approved").length };
  });
}

/** Planned and overdue: the day has passed and nobody marked it done or skipped. */
export const overdue = (list: StoredActivity[], today: string) => list.filter((a) => (a.status === "planned" || a.status === "approved") && !a.making && a.day && a.day < today);

/** What waits for the founder now: overdue work, wording to approve that goes out today or in the next two days, and open questions. */
export function needsYou(list: StoredActivity[], today: string, approval: boolean) {
  const late = overdue(list, today);
  const soon = list.filter((a) => approval && a.status === "planned" && !a.making && a.day >= today && a.day <= addDays(today, 2));
  const asked = list.filter((a) => a.ask && a.status !== "done" && a.status !== "skipped");
  const due = (a: StoredActivity) => `${a.day || "9999"} ${a.time || "99"}`;
  return [...new Set([...late, ...soon, ...asked])].sort((a, b) => due(a).localeCompare(due(b)));
}

/** Of the activities whose day has come, how many were done. */
export function kept(list: StoredActivity[], today: string, from: string) {
  const due = list.filter((a) => isMarketing(a) && a.day && a.day >= from && a.day <= today && a.status !== "idea" && !(a.day === today && a.status !== "done"));
  return { done: due.filter((a) => a.status === "done").length, due: due.length };
}

export const byKind = (list: StoredActivity[], label: Record<Kind, string>) =>
  [...Map.groupBy(list.filter((a) => a.status === "done"), (a) => a.kind)].map(([k, l]) => ({ label: label[k], value: l.length })).sort((a, b) => b.value - a.value);

const reactions = (p: StoredPost) => (p.likes == null && p.comments == null ? null : (p.likes ?? 0) + (p.comments ?? 0) + (p.saves ?? 0) + (p.shares ?? 0));
export const best = (posts: StoredPost[], n: number) =>
  posts.filter((p) => p.views != null).map((p) => ({ ...p, reactions: reactions(p) })).sort((a, b) => b.views! - a.views! || (b.reactions ?? 0) - (a.reactions ?? 0)).slice(0, n);

const MIN_POSTS = 3;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Typical (median) views per publishing weekday, only for weekdays with enough posts to mean something. */
export function byWeekday(posts: StoredPost[], tz: string) {
  const name = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: tz });
  const groups = Map.groupBy(posts.filter((p) => p.views != null && p.at), (p) => name.format(new Date(p.at)));
  return DAYS.flatMap((d) => {
    const v = (groups.get(d) ?? []).map((p) => p.views!).sort((a, b) => a - b);
    if (v.length < MIN_POSTS) return [];
    const mid = Math.floor(v.length / 2);
    return [{ label: `${d} (${v.length} posts)`, value: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2 }];
  });
}

/** The published item an activity points to, when it is on our own channel. */
export function postOf(a: StoredActivity, posts: StoredPost[]): StoredPost | undefined {
  if (!a.link) return undefined;
  const own = of(posts, a.app, a.platform);
  const u = new URL(a.link);
  const id = u.searchParams.get("v") ?? (/^\/shorts\/([\w-]+)/.exec(u.pathname)?.[1] || (u.hostname === "youtu.be" ? u.pathname.slice(1) : null));
  // A comment's link names the video it was left on, so it counts only when that video is ours.
  if (a.platform === "youtube") return own.find((p) => p.id === id);
  const code = (s: string) => /\/(?:p|reel|reels)\/([\w-]+)/.exec(s)?.[1];
  return own.find((p) => code(p.url) && code(p.url) === code(a.link));
}
