import { z } from "zod";
import { tools } from "@/content/tools";

/**
 * The only things that can be counted, and the names they are counted under. Everything a browser sends
 * is matched against these lists, so no free text from a visitor can reach the database.
 */
export const SOURCES = [
  "Google", "Other search engines", "AI assistants", "YouTube", "Instagram", "Facebook", "LinkedIn", "WhatsApp", "X", "Reddit", "Email", "Our own apps", "Other websites", "Direct or unknown",
] as const;

/** Address of each app (`<key>.wonderapps.biz`, or its own `<key>.com` for The Ways of the Wise) → its page on this site and its name. */
export const APP_HOSTS = {
  home: { slug: "wonderhome", name: "WonderHome" },
  works: { slug: "wonderworks", name: "WonderWorks" },
  creator: { slug: "wondercreator", name: "Wonder Creator" },
  ark: { slug: "wonderark", name: "WonderArk" },
  id: { slug: "wonderid", name: "WonderID" },
  waysofwise: { slug: "waysofwise", name: "The Ways of the Wise" },
} as const;
const APP_KEYS = Object.keys(APP_HOSTS) as (keyof typeof APP_HOSTS)[];

const PAGES: Record<string, string> = {
  "/": "Home page",
  "/portfolio": "Investor portfolio",
  "/appstracker": "Progress tracker",
  "/decks": "Decks",
  "/contact": "Contact",
  "/careers": "Careers",
  "/privacy": "Privacy",
  "/terms": "Terms",
  "/cookies": "Cookies",
  "/disclaimer": "Disclaimer",
  "/accessibility": "Accessibility",
  "/security": "Security",
  "/other": "Other pages",
  ...Object.fromEntries(tools.map((t) => [`/tools/${t.slug}`, t.name])),
  ...Object.fromEntries(Object.values(APP_HOSTS).flatMap((a) => [[`/startups/${a.slug}`, `${a.name} page`], [`/portfolio/${a.slug}`, `${a.name} investor page`], [`/decks/${a.slug}`, `${a.name} deck`]])),
};
export const pageName = (key: string) => PAGES[key] ?? key;

/** The name a path is counted under. Null for private pages, which are never counted. */
export function pageKey(path: string): string | null {
  const p = path.replace(/\/+$/, "") || "/";
  if (/^\/(dashboard|ticket-answer|careers\/status)(\/|$)/.test(p)) return null;
  if (p.startsWith("/careers/")) return "/careers"; // which job was read is nobody's business
  return Object.hasOwn(PAGES, p) ? p : "/other";
}

const event = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("view"), page: z.string().max(300), source: z.enum(SOURCES).optional() }),
  z.object({ kind: z.enum(["file", "failed", "done"]), page: z.string().max(300), source: z.enum(SOURCES).optional(), after: z.string().max(300).optional() }),
  z.object({ kind: z.literal("click"), page: z.string().max(300), app: z.enum(APP_KEYS as [keyof typeof APP_HOSTS]) }),
]);

export type Count = { kind: "view" | "visit" | "file" | "done" | "failed" | "next" | "click"; name: string; detail: string };

export const deviceOf = (ua: string) => (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "Tablet" : /Mobi|iPhone|Android/i.test(ua) ? "Phone" : "Computer");
export const isBot = (ua: string) => !ua || /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|python|monitor/i.test(ua);

/** What one message adds to the day's totals. Empty when it isn't something we count. */
export function countsFor(body: unknown, ua: string): Count[] {
  const parsed = event.safeParse(body);
  if (!parsed.success || isBot(ua)) return [];
  const e = parsed.data;
  const page = pageKey(e.page);
  if (!page) return [];
  if (e.kind === "view") return [{ kind: "view", name: page, detail: "" }, ...(e.source ? [{ kind: "visit" as const, name: e.source, detail: deviceOf(ua) }] : [])];
  if (e.kind === "click") return [{ kind: "click", name: APP_HOSTS[e.app].slug, detail: page }];
  if (!page.startsWith("/tools/")) return [];
  const before = e.after ? pageKey(e.after) : null;
  return [
    { kind: e.kind, name: page, detail: `${deviceOf(ua)}|${e.source ?? ""}` },
    ...(before?.startsWith("/tools/") && before !== page ? [{ kind: "next" as const, name: page, detail: before }] : []),
  ];
}
