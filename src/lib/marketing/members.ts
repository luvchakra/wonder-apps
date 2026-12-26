import { z } from "zod";
import type { AppId } from "./schema";

/**
 * Where new members came from: totals each app gives through one read-only view
 * (`wonderapps_dashboard.new_members_by_source`). Shapes and sums only; nothing here can describe a person.
 */
export const SOURCES = {
  google: "Google", search: "Other search engines", ai: "AI assistants", youtube: "YouTube", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", whatsapp: "WhatsApp", x: "X", reddit: "Reddit",
  email: "Email", wonderapps: "wonderapps.biz and our other apps", share: "Shared link or invitation", other: "Other websites", direct: "Direct, no trace", unknown: "Not known",
} as const;
export type Source = keyof typeof SOURCES;

/** A tag or page an app gives. Anything that isn't a plain name is dropped, so no free text gets stored or shown. */
const tag = z.string().regex(/^[a-z0-9-]{1,40}$/).catch("");
const row = z.object({
  day: z.iso.date(),
  source: z.enum(Object.keys(SOURCES) as [Source, ...Source[]]).catch("other"),
  medium: tag,
  campaign: tag,
  landing: z.string().regex(/^(other|\/[a-z0-9/_-]{0,80})$/i).catch(""),
  members: z.number().int().positive(),
});
export type MemberRow = z.infer<typeof row>;

/** Every row of one app, or null when the list itself is wrong: a half-read list would show too few members. */
export function memberRows(raw: unknown): MemberRow[] | null {
  const r = z.array(row).safeParse(raw);
  return r.success ? r.data : null;
}

/** Why there are no numbers yet, when that is part of setting up and not a failure. */
export const NOT_YET = { not_connected: "This app isn't connected to the portal yet.", not_recorded: "This app doesn't record it yet." } as const;
export type AppMembers = { app: AppId; rows: MemberRow[]; at: string; okAt: string | null; problem: string | null };

export const sum = (l: MemberRow[]) => l.reduce((s, r) => s + r.members, 0);
export const between = (l: MemberRow[], from: string, to: string) => l.filter((r) => r.day >= from && r.day <= to);
/** The first day with a source that is known. Members from before it can't be placed. */
export const since = (l: MemberRow[]) => l.filter((r) => r.source !== "unknown").reduce<string | null>((a, r) => (!a || r.day < a ? r.day : a), null);

function grouped(l: MemberRow[], key: (r: MemberRow) => string) {
  const by = new Map<string, number>();
  for (const r of l) by.set(key(r), (by.get(key(r)) ?? 0) + r.members);
  return [...by].map(([k, value]) => ({ key: k, value })).sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
}

/** Members per source, most first, with "Not known" always last. */
export function bySource(l: MemberRow[]) {
  const g = grouped(l, (r) => r.source).map((x) => ({ source: x.key as Source, label: SOURCES[x.key as Source], value: x.value }));
  return [...g.filter((x) => x.source !== "unknown"), ...g.filter((x) => x.source === "unknown")];
}

export const byLanding = (l: MemberRow[]) => grouped(l.filter((r) => r.landing), (r) => r.landing).map((x) => ({ label: x.key === "other" ? "Another page" : x.key, value: x.value }));

/** Members per tagged link: the post, advert, email or shared thing that brought them. */
export const byLink = (l: MemberRow[]) =>
  grouped(l.filter((r) => r.campaign), (r) => `${r.source}|${r.medium}|${r.campaign}`).map((x) => {
    const [source, medium, campaign] = x.key.split("|") as [Source, string, string];
    return { source, medium, campaign, value: x.value };
  });

/** Members who came through the link of one marketing activity. Null while the app gives no numbers. */
export function fromActivity(all: AppMembers[], a: { app: AppId; platform: string; id: string }): number | null {
  const m = all.find((x) => x.app === a.app);
  return m?.okAt ? sum(m.rows.filter((r) => r.campaign === a.id && r.source === a.platform)) : null;
}
