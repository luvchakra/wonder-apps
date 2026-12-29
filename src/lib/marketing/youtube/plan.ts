import { gaps, inIndia, instant, LEAD_MS, rowInstant, spread, type Row } from "./list";

/**
 * Our own timetable for the linked folder: every video stays here until shortly before its time. Pure rules, used after
 * every change and before every run, so the page and the server always agree.
 */
/**
 * A video goes to YouTube, still private, when its time is this near, and YouTube makes it public to the minute. The server
 * looks every two hours, and a free timer may be up to an hour late: that leaves at least one more try before the time.
 */
export const AHEAD_MS = 6 * 3_600_000;
/** More than this on one day may meet a channel's own daily limit, which YouTube doesn't tell. */
export const DAY_FULL = 10;

/** Still on our side, free to change and to move. */
export const waiting = (r: Row) => !r.videoId && !r.upload && !r.skip;
/** On the timetable: complete, and nothing was refused. */
export const planned = (r: Row) => waiting(r) && !r.held && !r.problem && !gaps(r).length;
/** Whether the server should send it now. */
export function due(r: Row, now: number): boolean {
  if (r.skip || r.problem || r.upload) return !!r.upload && !r.skip && !r.problem;
  if (gaps(r).length || (r.held && !r.now)) return false;
  const at = rowInstant(r);
  return at === null ? !!(r.hold || r.now) : at >= now + LEAD_MS && at <= now + AHEAD_MS;
}

type Times = Partial<Pick<Row, "day" | "time">> & { slot?: boolean; late?: number };
/** New times for a channel's videos, by key: those without one get the next free posting time, and one that missed its time gets another. */
export function replan(rows: Row[], times: string[], now: number): Map<string, Times> {
  const out = new Map<string, Times>();
  const today = inIndia(now).day;
  const byName = (a: Row, b: Row) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true });
  const open = rows.filter((r) => planned(r) && !r.hold && !r.now).sort(byName);
  const auto = open.filter((r) => r.slot || (!r.day && !r.time));
  const fixed = open.filter((r) => !auto.includes(r));
  const taken = new Set(rows.filter((r) => !r.skip && !open.includes(r)).flatMap((r) => rowInstant(r) ?? []));
  const give = (r: Row, day: string, time: string, more: Times = {}) => {
    taken.add(instant(day, time)!);
    if (day !== r.day || time !== r.time || Object.entries(more).some(([k, v]) => r[k as "slot"] !== v)) out.set(r.key, { day, time, ...more });
  };
  const late: Row[] = [];
  // The founder's own times first: they stay as they are, also two at the same time.
  for (const r of [...fixed].sort((a, b) => Number(!!b.own?.includes("time")) - Number(!!a.own?.includes("time")) || (rowInstant(a) ?? Infinity) - (rowInstant(b) ?? Infinity) || byName(a, b))) {
    let at = rowInstant(r);
    if (at === null) {
      // The file gives only the day, or only the time.
      const s = r.time ? spread(1, today, [r.time], 1, now, taken)[0] : spread(1, r.day, times, 1, now, taken)[0];
      if (s) give(r, s.day, s.time);
      continue;
    }
    if (at < now + LEAD_MS) { late.push(r); continue; }
    // One text for a short and a wide video gives both the same time: the second follows a quarter of an hour later.
    if (!r.own?.includes("time")) while (taken.has(at)) at += 15 * 60_000;
    const { day, time } = inIndia(at);
    give(r, day, time);
  }
  // Soon after a posting time rather than weeks later, when the posting times themselves are taken.
  const half = (t: string) => inIndia(instant(today, t)! + 30 * 60_000).time;
  for (const r of late) {
    const s = spread(1, today, [...times, ...times.map(half)], 1, now, taken)[0];
    if (s) give(r, s.day, s.time, { late: r.late ?? rowInstant(r)! });
  }
  const order = auto.sort((a, b) => (rowInstant(a) ?? Infinity) - (rowInstant(b) ?? Infinity) || byName(a, b));
  spread(order.length, today, times, 1, now, taken).forEach((s, i) => give(order[i], s.day, s.time, { slot: true }));
  return out;
}

/** Days on which more would go up than the channel may allow. */
export function fullDays(rows: Row[]): { day: string; count: number }[] {
  const days = new Map<string, number>();
  for (const r of rows) if (planned(r) && rowInstant(r) !== null) days.set(r.day, (days.get(r.day) ?? 0) + 1);
  return [...days].filter(([, n]) => n > DAY_FULL).map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day));
}
