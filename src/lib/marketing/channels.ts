import { partsOf } from "./calendar";
import { APPS, BANKED, PLATFORMS, type Account, type Activity, type Answer, type AppId, type Comment, type Platform } from "./schema";

type Item = Activity & { id: string };
type Channel = Pick<Account, "mode" | "url" | "comment"> & { app: AppId; platform: Platform };
/** Promotional emails sent from the portal, per day and app. Null when they couldn't be read. */
export type PortalSends = { day: string; app: string; sent: number; unsure: number }[] | null;
/** Why something waits. `on` is the day a person or Claude wrote it; without one it is worked out from the records. */
export type Why = { text: string; on?: string };
export type ChannelRow = {
  app: AppId;
  /** Null for an app that has no accounts yet. */
  place: Platform | "email" | null;
  /** Videos that are live, or emails sent. */
  out: number;
  toGo: number;
  /** Finished videos without a date. */
  ready: number;
  next: { day: string; time: string } | null;
  /** The day of the last one. */
  until: string;
  /** Videos: how many are still to go today. */
  today: number;
  mail?: { perDay: number; replies: number; bounces: number; checked: string };
  comments: Why[];
};

const at = (x: { day: string; time: string }) => `${x.day} ${x.time || "99"}`;
/** A comment lasts until its end date, so that an old one never lingers. */
const said = (c: Comment | undefined, today: string): Why[] => (c && c.until >= today ? [{ text: c.text, on: c.on }] : []);

/** Marketing videos only (Shorts, reels and full-size ones): no comments, posts, course videos, ideas or skipped ones. Each part of a series counts. */
function videos(list: Item[], today: string, clock: string) {
  const dated: { day: string; time: string }[] = [];
  let out = 0, ready = 0;
  for (const a of list) {
    if (!BANKED.has(a.kind) || a.status === "idea" || a.status === "skipped") continue;
    if (a.status === "running") for (const p of partsOf(a)) { if (p.link) out++; else dated.push(p); }
    else if (a.status === "done") out++;
    else if (a.day) dated.push(a);
    else if (!a.making) ready++;
  }
  dated.sort((a, b) => at(a).localeCompare(at(b)));
  const ahead = dated.filter((x) => at(x) >= `${today} ${clock}`);
  const late = dated.length - ahead.length;
  return {
    out, toGo: dated.length, ready,
    next: ahead[0] ? { day: ahead[0].day, time: ahead[0].time } : null,
    until: dated.at(-1)?.day ?? "",
    today: dated.filter((x) => x.day === today).length,
    late: late ? [{ text: `${late} should be out by now and ${late === 1 ? "isn't" : "aren't"} recorded.` }] : [],
  };
}

/** Automatic replies aren't replies. */
const replied = (e: NonNullable<Activity["emails"]>) => Math.max(e.replies, (e.answers ?? []).filter((a) => a.kind !== "auto").length);
export type AnswerRow = Answer & { app: AppId };
/** Everyone who answered our emails, newest first. */
export const answerRows = (list: Item[], only?: AppId): AnswerRow[] =>
  list
    .filter((a) => a.platform === "email" && (!only || a.app === only))
    .flatMap((a) => (a.emails?.answers ?? []).map((x) => ({ ...x, app: a.app })))
    .reverse()
    .sort((a, b) => b.on.localeCompare(a.on));

/** An app's campaigns together. What the portal sent is counted from its own log, the rest is what the record says. */
function emails(list: Item[], app: AppId, sends: PortalSends, today: string, clock: string): ChannelRow | null {
  const l = list.flatMap((a) => (a.platform === "email" && a.emails && a.status !== "skipped" ? [a.emails] : []));
  if (!l.length) return null;
  const sum = (f: (e: (typeof l)[number]) => number) => l.reduce((n, e) => n + f(e), 0);
  const portal = (from: string) => (sends ?? []).filter((s) => s.app === app && s.day >= from).reduce((n, s) => n + s.sent + s.unsure, 0);
  const sent = (e: (typeof l)[number]) => e.sent + (e.portalFrom ? portal(e.portalFrom) : 0);
  const left = (e: (typeof l)[number]) => Math.max(0, e.total - sent(e));
  const dates = l.filter((e) => left(e) && e.next).map((e) => ({ day: e.next, time: e.time })).sort((a, b) => at(a).localeCompare(at(b)));
  const next = dates.find((d) => at(d) >= `${today} ${clock}`) ?? null;
  return {
    app, place: "email", out: sum(sent), toGo: sum(left), ready: 0, next, today: 0,
    until: l.filter(left).map((e) => e.until).sort().at(-1) ?? "",
    mail: { perDay: sum((e) => (left(e) ? e.perDay : 0)), replies: sum(replied), bounces: sum((e) => e.bounces), checked: l.map((e) => e.checked).sort().at(-1) ?? "" },
    comments: [
      ...l.flatMap((e) => said(e.comment, today)),
      ...(dates.some((d) => at(d) < `${today} ${clock}`) ? [{ text: "The last batch isn't recorded yet." }] : []),
      ...(!sends && l.some((e) => e.portalFrom) ? [{ text: "The portal's own log couldn't be read, so its emails aren't counted." }] : []),
    ],
  };
}

/** Where every channel stands: a row per account, one for an app that waits for its accounts, and one for its emails. Apps with something to go come first. `clock` is the time now, as in 18:30. */
export function channelRows(list: Item[], channels: Channel[], sends: PortalSends, today: string, clock: string): ChannelRow[] {
  const apps = APPS.map(({ id: app }): ChannelRow[] => {
    const mine = list.filter((a) => a.app === app);
    const all = channels.filter((c) => c.app === app);
    const open = all.filter((c) => c.url);
    const rows = open.map((c): ChannelRow => {
      const { late, ...v } = videos(mine.filter((a) => a.platform === c.platform), today, clock);
      const written = said(c.comment, today);
      const shut = c.mode === "on" ? [] : [{ text: c.mode === "paused" ? "Paused: nothing goes out until it is switched on." : "Switched off." }];
      return { app, place: c.platform, ...v, comments: [...(written.length ? written : shut), ...late] };
    });
    if (!open.length) {
      const { late, ...v } = videos(mine.filter((a) => a.platform in PLATFORMS), today, clock);
      const written = all.flatMap((c) => said(c.comment, today));
      const why = all.some((c) => c.mode === "paused") ? "Marketing is on hold." : v.ready || v.toGo ? "Waiting for the accounts to be created." : "";
      if (why || written.length) rows.push({ app, place: null, ...v, comments: [...(written.length ? written : [{ text: why }]), ...late] });
    }
    const mail = emails(mine, app, sends, today, clock);
    return mail ? [...rows, mail] : rows;
  });
  const busy = (rows: ChannelRow[]) => rows.some((r) => r.place && r.toGo);
  return [...apps.filter(busy), ...apps.filter((r) => !busy(r))].flat();
}
