import { z } from "zod";

/**
 * Promotional email: one shared mailbox, and per app a brand (sender name, logo, colour) and the
 * wording of its emails. Shapes shared by the store, the API and the page. No addresses here.
 */
export const APPS = [
  { id: "wonderhome", name: "WonderHome", site: "https://home.wonderapps.biz", color: "#0f766e" },
  { id: "wonderworks", name: "WonderWorks", site: "https://works.wonderapps.biz", color: "#2b3fae" },
  { id: "wondercreator", name: "Wonder Creator", site: "https://creator.wonderapps.biz", color: "#be185d" },
  { id: "wonderark", name: "WonderArk", site: "https://ark.wonderapps.biz", color: "#1d4ed8" },
  { id: "wonderid", name: "WonderID", site: "https://id.wonderapps.biz", color: "#3730a3" },
  { id: "waysofwise", name: "The Ways of the Wise", site: "https://waysofwise.com", color: "#f29a2e" },
  { id: "wonderapps", name: "WonderApps", site: "https://wonderapps.biz", color: "#1b2140" },
] as const;
export type AppId = (typeof APPS)[number]["id"];
const appId = z.enum(APPS.map((a) => a.id) as [AppId, ...AppId[]]);

/** One line, and nothing that could end up as an extra header. */
const line = (max: number) => z.string().trim().max(max).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, "Use one line of plain text.");
const https = z.url({ protocol: /^https$/, error: "Use a full address that starts with https://" }).max(300);

export const LOGO_MAX = 200_000;
export const logo = z.string().max(LOGO_MAX, "That logo is too large.").regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/, "Use a PNG or JPEG picture.");

export const brand = z.object({
  /** What the reader sees as the sender. */
  name: line(60).min(1, "Give the sender name."),
  site: https,
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Pick a colour."),
  logo: logo.or(z.literal("")),
  /** One sentence about the business, in the footer. */
  about: line(200),
  /** On hold: tests only, nothing can go to anyone else. */
  hold: z.boolean(),
});
export type Brand = z.infer<typeof brand>;

export const wording = z.object({
  app: appId,
  title: line(100).min(1, "Give it a name, so you can find it again."),
  subject: line(150).min(1, "Give the subject."),
  body: z.string().trim().min(1, "Write the email.").max(6000),
  button: line(40),
  link: https.or(z.literal("")),
  /** Why the reader is getting it, e.g. where the address came from. */
  why: line(200).min(1, "Say why the reader is getting this email."),
  archived: z.boolean(),
}).refine((w) => !w.button === !w.link, { error: "The button needs both its words and its link, or neither.", path: ["button"] });
export type Wording = z.infer<typeof wording>;

/** At most this many emails to one address from one app: the first and one follow-up. */
export const PER_PERSON = 2;
export const DAILY_MAX = 50;
export const daily = z.number().int().min(1).max(DAILY_MAX);

/** Plain addresses only: no names, lists, comments or quoting. */
export const address = z.string().trim().toLowerCase().max(254).regex(/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/, "That isn't an email address.");

/** `copyTo`: gets a separate copy of every real email, for review. Readers never see it. */
const copyTo = address.or(z.literal(""));
export const mailbox = z.object({ address, daily, copyTo: copyTo.default(""), sealed: z.string().max(2000) });

const version = z.number().int().min(0);
export const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mailbox"), address, password: z.string().max(100), version }),
  z.object({ action: z.literal("sending"), daily, copyTo, version }),
  z.object({ action: z.literal("brand"), app: appId, brand, version }),
  z.object({ action: z.literal("wording"), id: z.string().regex(/^[a-z0-9-]{1,40}$/).nullable(), wording, version }),
  z.object({ action: z.literal("no_contact"), addresses: z.array(address).min(1).max(500) }),
  z.object({ action: z.literal("test"), id: z.string().max(40) }),
  z.object({ action: z.literal("send"), id: z.string().max(40), version, brandVersion: version, to: address, org: line(120) }),
]);
export type Change = z.infer<typeof change>;

export const defaultBrand = (id: AppId): Brand => {
  const a = APPS.find((x) => x.id === id)!;
  return { name: a.name, site: a.site, color: a.color, logo: "", about: id === "wonderapps" ? "" : `${a.name} is part of WonderApps.`, hold: false };
};

/** `email`: the id of the wording this person gets, when the line names one. */
export type Recipient = { to: string; org: string; email?: string };

/** Reads one person per line: "address" or "address, organisation", and "| email id" after it for a list with several emails. Repeats are dropped. */
export function parseRecipients(text: string): { people: Recipient[]; bad: string[] } {
  const people = new Map<string, Recipient>();
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const bar = raw.lastIndexOf("|");
    const who = bar < 0 ? raw : raw.slice(0, bar);
    const email = bar < 0 ? "" : raw.slice(bar + 1).trim();
    const cut = who.search(/[,;\t]/);
    const a = address.safeParse(cut < 0 ? who : who.slice(0, cut));
    const org = line(120).safeParse(cut < 0 ? "" : who.slice(cut + 1).replace(/\t/g, " "));
    if (!a.success || !org.success) bad.push(raw.trim());
    else if (!people.has(a.data)) people.set(a.data, { to: a.data, org: org.data, ...(email ? { email } : {}) });
  }
  return { people: [...people.values()], bad };
}
