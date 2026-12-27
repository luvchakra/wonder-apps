import { addDays } from "@/lib/dashboard/window";
import { BANKED, UNLIMITED, type Account, type Activity, type AppId, type Kind, type Place } from "./schema";

type Item = Activity & { id: string };
type Channel = Pick<Account, "bank"> & { app: AppId; platform: Place };
/** done; ready to go out; waits for the founder's yes; or its day has passed; the video isn't finished. */
export type SlotState = "done" | "making" | "planned" | "waiting" | "late";
export type Slot = { key: string; id: string; app: AppId; platform: Place; kind: Kind; title: string; day: string; time: string; state: SlotState; link: string; topic?: string };

/** The dated parts of a series: a fixed number a day at set times, unless a part carries its own day. */
export function partsOf(a: Activity) {
  const s = a.series;
  if (!s || !a.day) return [];
  return s.parts.map((p, i) => ({
    title: p.title,
    link: p.link,
    day: p.day ?? addDays(a.day, Math.floor(i / s.times.length)),
    time: p.time ?? (p.day ? "" : s.times[i % s.times.length]),
  }));
}

/** How far a long job is. A series counts the parts that have a link. */
export function progressOf(a: Activity): { done: number; total: number } | null {
  if (a.series) return { done: a.series.parts.filter((p) => p.link).length, total: a.series.parts.length };
  return a.progress?.total ? a.progress : null;
}

/** The day this video's channel began a bank, or "". Until the bank is big enough only today's videos have times. */
export const bankSince = (a: Activity, channels: Channel[]) => (BANKED.has(a.kind) && channels.find((c) => c.app === a.app && c.platform === a.platform)?.bank) || "";

export type Bank = { app: AppId; on: Place[]; since: string; done: number; total: number };
/** How many videos of each app's bank are up, over the channels that are building one. */
export function banks(list: Item[], channels: Channel[]): Bank[] {
  const out = new Map<AppId, Bank>();
  for (const c of channels) {
    if (!c.bank) continue;
    const b = out.get(c.app) ?? { app: c.app, on: [], since: c.bank, done: 0, total: 0 };
    for (const a of list) {
      if (a.app !== c.app || a.platform !== c.platform || !BANKED.has(a.kind)) continue;
      const p = a.status === "running" ? progressOf(a) : a.status === "done" && a.day >= c.bank ? { done: 1, total: 1 } : a.status === "planned" || a.status === "approved" ? { done: 0, total: 1 } : null;
      b.done += p?.done ?? 0;
      b.total += p?.total ?? 0;
    }
    out.set(c.app, { ...b, on: [...b.on, c.platform], since: c.bank < b.since ? c.bank : b.since });
  }
  return [...out.values()];
}

const byTime = (a: Slot, b: Slot) => `${a.day} ${a.time || "99"} ${a.key}`.localeCompare(`${b.day} ${b.time || "99"} ${b.key}`);

/** Everything with a date, one slot per post, soonest first. A channel that is building a bank shows its videos of today, and what is out or waits for a yes. Ideas, skipped work and jobs without parts have no slot. */
export function slots(list: Item[], today: string, approval: boolean, channels: Channel[] = []): Slot[] {
  const banked = new Set(list.filter((a) => bankSince(a, channels)).map((a) => a.id));
  return list.flatMap((a): Slot[] => {
    const base = { id: a.id, app: a.app, platform: a.platform, kind: a.kind };
    if (a.status === "running") return partsOf(a).map((p, i) => ({ ...base, key: `${a.id}-${i}`, title: p.title, day: p.day, time: p.time, link: p.link, state: p.link ? "done" : p.day < today ? "late" : "planned" }));
    if (!a.day || a.status === "idea" || a.status === "skipped") return [];
    const state = a.status === "done" ? "done" : a.making ? "making" : a.day < today ? "late" : approval && a.status === "planned" ? "waiting" : "planned";
    return [{ ...base, key: a.id, title: a.title, day: a.day, time: a.time, link: a.link, state, ...(a.video ? { topic: a.video.subject + (a.video.lang === "hi" ? ", in Hindi" : "") } : {}) }];
  }).filter((s) => s.state === "done" || s.state === "waiting" || s.day === today || !banked.has(s.id)).sort(byTime);
}

/** Channels that are paused although posts wait on them, with how many. */
export function onHold(list: Item[], channels: (Channel & Pick<Account, "mode">)[]) {
  return channels.filter((c) => c.mode === "paused").map((c) => ({
    app: c.app,
    platform: c.platform,
    waiting: list.filter((a) => a.app === c.app && a.platform === c.platform).reduce((n, a) => n + (a.status === "running" && a.series ? a.series.parts.filter((p) => !p.link).length : a.status === "planned" || a.status === "approved" ? 1 : 0), 0),
  })).filter((x) => x.waiting);
}

export type Topic = { title: string; app: AppId; slots: Slot[] };
/** One day's slots with the same topic on several channels put together: "Photos (reel)" and "Photos (Short)" are one line. */
export function topics(day: Slot[]): Topic[] {
  const out = new Map<string, Topic>();
  for (const s of day) {
    const title = s.topic ?? s.title.replace(/ \((?:reel|Short|full video)\)$/, "");
    const key = `${s.app} ${title}`;
    const t = out.get(key);
    if (t) t.slots.push(s);
    else out.set(key, { title, app: s.app, slots: [s] });
  }
  return [...out.values()];
}

/** How many parts of running series fall on these days for one channel. They use up its limits like any other post. */
export const partsWithin = (all: Item[], app: AppId, platform: Place, inside: (day: string) => boolean) =>
  all.filter((x) => x.status === "running" && x.app === app && x.platform === platform && !UNLIMITED.has(x.kind)).flatMap(partsOf).filter((p) => inside(p.day)).length;

/** The days a month view shows: whole weeks, Monday first. */
export function monthDays(day: string): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => addDays(first, i - lead));
}
