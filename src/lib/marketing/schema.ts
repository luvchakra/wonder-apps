import { z } from "zod";
import { chatAddress } from "@/lib/dashboard/chat-links";

/** Marketing per app on YouTube and Instagram: shapes shared by the store, the API and the pages. */
export const APPS = [
  { id: "wonderhome", name: "WonderHome", color: "#12c372" },
  { id: "wonderworks", name: "WonderWorks", color: "#dfb9fc" },
  { id: "wondercreator", name: "Wonder Creator", color: "#f233b4" },
  { id: "wonderark", name: "WonderArk", color: "#1387fe" },
  { id: "wonderid", name: "WonderID", color: "#c65d26" },
  { id: "waysofwise", name: "The Ways Of Wise", color: "#f8d624" },
  { id: "wonderapps", name: "WonderApps", color: "#c3c2b7" },
] as const;
export type AppId = (typeof APPS)[number]["id"];
export const PLATFORMS = { youtube: "YouTube", instagram: "Instagram" } as const;
export type Platform = keyof typeof PLATFORMS;
/** Everywhere marketing work happens. Only the platforms have a channel with numbers, limits and a key. */
export const PLACES = { ...PLATFORMS, email: "Email", website: "Websites" } as const;
export type Place = keyof typeof PLACES;
export const isApp = (v: unknown): v is AppId => APPS.some((a) => a.id === v);

const appId = z.enum(APPS.map((a) => a.id) as [AppId, ...AppId[]]);
const platform = z.enum(["youtube", "instagram"]);
const place = z.enum(Object.keys(PLACES) as [Place, ...Place[]]);
const text = (max: number) => z.string().trim().max(max);
const https = z.url({ protocol: /^https$/, error: "Use a full address that starts with https://" }).max(500);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time such as 18:30.");
const ymd = z.iso.date("Pick a date.");

/** The rules every marketing post and comment follows, for every app. The defaults are the careful ones. */
export const controls = z.object({
  /** One switch that holds everything. */
  paused: z.boolean(),
  /** Nothing goes out before a person presses Approve on its exact wording. */
  approval: z.boolean(),
  from: clock,
  to: clock,
  /** 0 is Sunday. */
  days: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one day."),
  /** Read the channels' numbers automatically. */
  collect: z.boolean(),
}).refine((c) => c.from < c.to, { error: "The end time must be later than the start time.", path: ["to"] });
export type Controls = z.infer<typeof controls>;
export const defaultControls: Controls = { paused: false, approval: true, from: "09:00", to: "21:00", days: [0, 1, 2, 3, 4, 5, 6], collect: true };

/** What holds a channel up, in one line. It shows with its date until `until`, so that an old one never lingers. */
const comment = z.object({ text: text(240).min(1), on: ymd, until: ymd });
export type Comment = z.infer<typeof comment>;

export const READY_LEAST = 5;
export const MODES = { on: "On", paused: "Paused", off: "Off" } as const;
export const account = z.object({
  mode: z.enum(["on", "paused", "off"]),
  /** "" until the channel exists. */
  url: https.or(z.literal("")),
  handle: text(100),
  /** YouTube's own id for the channel: it stays the same when the handle changes. */
  channelId: z.string().regex(/^UC[\w-]{22}$/).or(z.literal("")),
  perDay: z.number().int().min(1).max(20),
  perWeek: z.number().int().min(1).max(100),
  /** Followers to reach; 0 is no goal. */
  goal: z.number().int().min(0).max(100_000_000),
  note: text(1000),
  /** The day a bank of videos was begun, or "". While it is set, videos go out as soon as they are ready: dates, hours and limits don't hold them. */
  bank: ymd.or(z.literal("")).optional(),
  /** Finished videos waiting to go out. The founder wants 5 or 6 per channel, no more, so that they stay recent. Absent is not known. */
  ready: z.number().int().min(0).max(1000).optional(),
  comment: comment.optional(),
});
export type Account = z.infer<typeof account>;
/** WonderID starts paused: its marketing waits for the founder's word. */
export const defaultAccount = (app: AppId): Account => ({ mode: app === "wonderid" ? "paused" : "off", url: "", handle: "", channelId: "", perDay: 2, perWeek: 6, goal: 0, note: "" });

export const KINDS = { video: "Marketing video", short: "Short or reel", post: "Post", story: "Story", comment: "Comment", lesson: "Course video", channel: "Channel change", email: "Email", page: "Website change", other: "Other" } as const;
export type Kind = keyof typeof KINDS;
/** These don't go out to an audience as marketing, so hours and limits don't apply. */
export const UNLIMITED = new Set<Kind>(["lesson", "channel", "page"]);
/** What a bank of videos is made of. */
export const BANKED = new Set<Kind>(["video", "short"]);
export const STATUSES = { idea: "Idea", planned: "Planned", approved: "Approved", running: "Under way", done: "Done", skipped: "Skipped" } as const;
export type Status = keyof typeof STATUSES;

/** What an answer to one of our emails says. */
export const ANSWERS = { yes: "Yes", question: "Question", no: "No, thanks", stop: "Asked to stop", auto: "Automatic reply" } as const;
export type AnswerKind = keyof typeof ANSWERS;
/** One answer. `who` is the organisation, or a role when a person wrote for themselves: never a person's name or an address. */
const answer = z.object({
  who: text(120).min(1).refine((w) => !w.includes("@"), "Name the organisation, not an address."),
  on: ymd,
  kind: z.enum(Object.keys(ANSWERS) as [AnswerKind, ...AnswerKind[]]),
  /** What they said, in a few words. */
  said: text(300),
  /** What happens now, such as "No more emails to them". */
  next: text(200),
});
export type Answer = z.infer<typeof answer>;

export const activity = z.object({
  app: appId,
  platform: place,
  kind: z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]),
  title: text(200).min(1, "Give it a name."),
  /** The exact words, or what will be shown. */
  text: text(8000),
  /** Where it goes: the video being answered, the page. */
  where: https.or(z.literal("")),
  /** When it goes out; for work under way, when it began. */
  day: ymd.or(z.literal("")),
  time: clock.or(z.literal("")),
  status: z.enum(Object.keys(STATUSES) as [Status, ...Status[]]),
  /** The published item. */
  link: https.or(z.literal("")),
  result: text(2000),
  /** What the founder has to decide or do, in one line. It puts the activity under "Needs you" until it is emptied. */
  ask: text(300).optional(),
  /** The Claude chat where that is answered. Without it, the shared chat. */
  chat: chatAddress,
  /** How far a job of many parts is, such as 3 of 26. A total of 0 shows nothing. */
  progress: z.object({ done: z.number().int().min(0), total: z.number().int().min(0).max(100_000) }).refine((p) => p.done <= p.total, "More is done than there is in total.").optional(),
  /** A marketing video: what it is about and its language. With the platform and the kind this places it in the app's list of videos. */
  video: z.object({ subject: text(60).min(1), lang: z.enum(["en", "hi"]) }).optional(),
  /** An email campaign in numbers, and who answered. Whoever sends updates it after each batch. */
  emails: z.object({
    /** Everyone approved to be written to, those already written to included. */
    total: z.number().int().min(0).max(100_000),
    /** Sent outside the portal, such as from the mailbox's own page. */
    sent: z.number().int().min(0).max(100_000),
    /** Emails the portal sent for this app from this day on are counted on top, from its own log. "" counts none. */
    portalFrom: ymd.or(z.literal("")),
    /** The next batch, its size and the last day. "" is no date. */
    next: ymd.or(z.literal("")),
    time: clock.or(z.literal("")),
    perDay: z.number().int().min(0).max(1000),
    until: ymd.or(z.literal("")),
    replies: z.number().int().min(0).max(100_000),
    bounces: z.number().int().min(0).max(100_000),
    /** The day replies and bounces were last counted, or "" for never. */
    checked: ymd.or(z.literal("")),
    comment: comment.optional(),
    /** Every answer that came back. Those from a person count as replies, whatever `replies` says. */
    answers: z.array(answer).max(120).optional(),
  }).refine((e) => e.sent <= e.total, "More were sent than there are in total.").optional(),
  /** The video isn't finished yet: it can't go out, and there is nothing to approve. */
  making: z.boolean().optional(),
  /** For work under way with a fixed rhythm: the times of a day, and each part in order. A part with a link is out. */
  series: z.object({
    times: z.array(clock).min(1).max(12),
    parts: z.array(z.object({ title: text(120).min(1), link: https.or(z.literal("")), day: ymd.optional(), time: clock.or(z.literal("")).optional() })).min(1).max(400),
  }).optional(),
}).refine((a) => a.day || a.status === "idea" || a.status === "skipped" || (a.video && (a.status === "planned" || a.status === "approved")), { error: "Pick a date. Only an idea can go without one.", path: ["day"] });
export type Activity = z.infer<typeof activity>;

/** The overall plan, in Markdown. */
export const plan = z.object({ text: text(30_000).min(1, "The plan is empty.") });

const version = z.number().int().min(0);
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("controls"), controls, version }),
  z.object({ action: z.literal("pause"), paused: z.boolean(), version }),
  z.object({ action: z.literal("account"), app: appId, platform, account: account.omit({ handle: true, channelId: true, url: true, ready: true, comment: true }).extend({ link: text(300) }), version }),
  z.object({ action: z.literal("mode"), app: appId, platform, mode: z.enum(["on", "paused"]), version: version.min(1) }),
  z.object({ action: z.literal("activity"), id: id.nullable(), activity, version }),
  z.object({ action: z.literal("approve"), id, version }),
  z.object({ action: z.literal("key"), app: appId, platform, key: z.string().trim().min(10, "That key is too short.").max(1000).regex(/^[\w.|~-]+$/, "That doesn't look like a key.") }),
  z.object({ action: z.literal("plan"), plan, version }),
  z.object({ action: z.literal("shift"), app: appId, platform, days: z.number().int().min(-60).max(60).refine((d) => d !== 0, "Choose how many days.") }),
  z.object({ action: z.literal("collect") }),
]);
export type Change = z.infer<typeof change>;

/** Changing any of these after a yes needs a new yes. */
const APPROVED_PARTS = ["app", "platform", "kind", "title", "text", "where"] as const;
/** The status to store. Only the Approve button gives a yes, and only for the wording it was pressed on. */
export function settledStatus(next: Activity, before: Activity | null): Status {
  if (next.status !== "approved") return next.status;
  return before?.status === "approved" && APPROVED_PARTS.every((k) => before[k] === next[k]) ? "approved" : "planned";
}

export type Channel = { platform: Platform; handle: string; url: string; channelId: string };
/** Reads a pasted link or name. A YouTube handle still needs its channel id looked up. Null when it isn't one. */
export function parseChannel(p: Platform, raw: string): Channel | null {
  const s = raw.trim();
  if (p === "instagram") {
    const m = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([a-z0-9._]{1,30})\/?(?:\?.*)?$/i.exec(s) ?? /^@?([a-z0-9._]{1,30})$/i.exec(s);
    const h = m?.[1].toLowerCase();
    return h ? { platform: p, handle: h, url: `https://www.instagram.com/${h}/`, channelId: "" } : null;
  }
  const byId = /^(?:(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/channel\/)?(UC[\w-]{22})(?:[/?].*)?$/.exec(s);
  if (byId) return { platform: p, handle: "", url: `https://www.youtube.com/channel/${byId[1]}`, channelId: byId[1] };
  const byHandle = /^(?:(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/)?@([\w.-]{3,30})(?:[/?].*)?$/.exec(s);
  return byHandle ? { platform: p, handle: `@${byHandle[1]}`, url: `https://www.youtube.com/@${byHandle[1]}`, channelId: "" } : null;
}
