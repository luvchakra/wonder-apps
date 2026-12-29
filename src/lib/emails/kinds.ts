import { z } from "zod";

/**
 * The kinds of email that reach the founder. This site's own are below; the other apps list theirs through
 * /api/app-emails. No address belongs in this file: the repository is public.
 */
export const CATEGORIES = [
  ["tickets", "Tickets"],
  ["accounts", "New accounts and tool use"],
  ["messages", "Messages from people"],
  ["reports", "Reports"],
  ["alerts", "Problems and alerts"],
  ["copies", "Copies of emails to others"],
  ["signin", "Sign-in and account emails"],
  ["services", "From outside services"],
] as const;
export type Category = (typeof CATEGORIES)[number][0];
const category = z.enum(CATEGORIES.map(([id]) => id) as [Category, ...Category[]]);

export const APP_NAMES: Record<string, string> = {
  hub: "WonderApps",
  works: "WonderWorks",
  creator: "Wonder Creator",
  home: "WonderHome",
  ark: "WonderArk",
  id: "WonderID",
  wise: "The Ways of the Wise",
  service: "Outside service",
};

export const MAX_TO = 5;
const address = z.string().trim().toLowerCase().max(200).pipe(z.email("That isn't a valid email address."));
export const addresses = z.array(address).max(MAX_TO, `At most ${MAX_TO} addresses.`).transform((l) => [...new Set(l)]);
/** What is typed in the box: addresses separated by commas, spaces or lines. */
export const splitAddresses = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

const line = (max: number) => z.string().trim().min(1).max(max);
/** One kind of email as its sender describes it. `fixed` says why its address can't be changed here; `url` is where it can. */
export const described = z.object({
  category,
  name: line(80),
  subject: line(200),
  about: line(300),
  often: line(120),
  to: addresses.default([]),
  fixed: line(200).optional(),
  url: z.url({ protocol: /^https$/ }).max(300).optional(),
});
export type Described = z.infer<typeof described>;

/** What another app may send to /api/app-emails. Rows from outside services aren't an app's to list. */
const id = z.string().regex(/^[a-z0-9-]{1,60}$/, "An id is small letters, digits and dashes.");
export const appCall = z.union([
  z.strictObject({ send: id }),
  z.strictObject({
    emails: z
      .array(described.extend({ id, category: category.exclude(["services"]) }))
      .min(1)
      .max(60)
      .refine((l) => new Set(l.map((e) => e.id)).size === l.length, "Two emails have the same id."),
  }),
]);

export const change = z.object({ kind: z.string().regex(/^[a-z]{1,20}:[a-z0-9-]{1,60}$/), to: addresses, version: z.number().int().min(0) });

type Own = Omit<Described, "to"> & { /** Someone must always receive it. */ needed?: true };
/** This site's own emails. Where each goes until the founder types an address is in store.ts. */
export const OWN = {
  tickets: { category: "tickets", name: "Top tickets", subject: "Morning tickets, 27 Dec: 2 urgent, 40 open", about: "The most urgent open tickets, with buttons to answer. Its answer links work only for the address set here.", often: "Every day at 8 AM and 6 PM" },
  accounts: { category: "accounts", name: "New account on any app", subject: "New account on WonderWorks, 27 Dec, 11:55:54", about: "How many new accounts and where they came from. All apps use this one address.", often: "Within 20 minutes of a new account, one per app" },
  tools: { category: "accounts", name: "A free tool was used", subject: "Someone used JPG to PDF on WonderApps, 27 Dec, 11:55:54", about: "Which free tools were used since the last check.", often: "At most every 20 minutes, only when a tool was used" },
  contact: { category: "messages", name: "Contact form", subject: "[WonderApps] partner enquiry from A Name", about: "A message somebody wrote on the contact page.", often: "Each time somebody writes", needed: true },
  weekly: { category: "reports", name: "Weekly briefing", subject: "WonderApps weekly · 15 to 21 Dec", about: "The week's numbers for every app.", often: "Mondays at 9 AM" },
  monthly: { category: "reports", name: "Monthly briefing", subject: "WonderApps monthly · November", about: "The month's numbers for every app.", often: "The 1st of each month at 9:15 AM" },
  releases: { category: "alerts", name: "A release stopped or needs you", subject: "WonderHome: a release stopped (HOME-12)", about: "Something that was going live failed, or waits for your answer.", often: "Only when it happens" },
  uploads: { category: "alerts", name: "A YouTube upload needs you", subject: "YouTube uploads: 1 thing needs you, 30 Dec, 8:12 PM", about: "A video on the Google Drive list couldn't go up, or the connection to Google ended.", often: "Only when it happens, at most every two hours" },
  collection: { category: "alerts", name: "Dashboard numbers not read", subject: "WonderApps dashboard: today's collection had 1 problem", about: "An app's numbers couldn't be read or saved that morning.", often: "At most once a day, only on a problem" },
  progress: { category: "alerts", name: "Progress figures not read", subject: "WonderApps progress figures: today's reading had 1 problem", about: "An app's progress couldn't be read that morning.", often: "At most once a day, only on a problem" },
  "promo-copy": { category: "copies", name: "Copy of each promotional email", subject: "The email's own subject", about: "A copy of every promotional email sent from the Promotions page. One address.", often: "Each time one is sent" },
  "sign-in": { category: "signin", name: "Portal sign-in link", subject: "Your WonderApps dashboard sign-in link", about: "The link that opens this portal.", often: "Each time you ask for one", fixed: "Goes to the address typed on the sign-in page" },
} as const satisfies Record<string, Own>;
export type OwnId = keyof typeof OWN;
