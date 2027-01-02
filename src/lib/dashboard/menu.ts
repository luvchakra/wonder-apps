import { storedKey } from "@/lib/app-key";

/**
 * The dashboard's menu: one Shared tab, then one tab per app. Inside an app's tab are only the
 * modules that app uses. A page is chosen by its address and shows one app when `app` is in it
 * (/dashboard/tickets?app=works), so an address never changes with the menu: emails, the app
 * projects and scheduled checks link to them.
 */
export type View = { label: string; href: string; /** Other addresses that open the same view. */ at?: string[] };
export type Module = { label: string; views: View[] };
export type Tab = { key: string; name: string; /** Under its mark on a phone. */ short: string; mark: string; modules: Module[] };
/** An app is named differently in each part of the portal; its tab knows them all. */
export type AppTab = Tab & { slug: string; plan: string; marketing: string; connections: string; aka: string[] };

const one = (label: string, href: string, at?: string[]): Module => ({ label, views: [{ label, href, at }] });
const D = "/dashboard";

export const SHARED: Tab = {
  key: "shared",
  name: "Shared",
  short: "Shared",
  mark: "/brands/wonderapps/mark.webp",
  modules: [
    { label: "Overview", views: [{ label: "Summary", href: D }, { label: "Users", href: `${D}/users` }] },
    { label: "Tickets", views: [{ label: "List", href: `${D}/tickets` }, { label: "Board", href: `${D}/tickets/board` }] },
    { label: "Releases", views: [{ label: "Apps", href: `${D}/cicd` }, { label: "Change requests", href: `${D}/tickets/changes` }] },
    { label: "Marketing", views: [{ label: "Now", href: `${D}/marketing`, at: [`${D}/marketing/activities`] }, { label: "Upload", href: `${D}/marketing/upload` }, { label: "New members", href: `${D}/marketing/members`, at: [`${D}/marketing/analysis`] }, { label: "Promotions", href: `${D}/promotions` }, { label: "Plan and rules", href: `${D}/marketing/controls`, at: [`${D}/marketing/plan`] }] },
    { label: "Plans", views: [{ label: "Go live", href: `${D}/plans` }, { label: "Go to market", href: `${D}/plans/market` }, { label: "Decks", href: `${D}/pitch` }, { label: "Documents", href: `${D}/plans/documents` }] },
    { label: "Finances", views: [{ label: "All apps", href: `${D}/finances` }, { label: "GST and audit", href: `${D}/finances/audit` }] },
    one("Website", `${D}/wonderapps`),
    { label: "Settings", views: [{ label: "Connections", href: `${D}/connections` }, { label: "Emails", href: `${D}/emails` }, { label: "Newsletter", href: `${D}/newsletter` }, { label: "More pages", href: `${D}/more` }] },
  ],
};

/** Pages that were taken off the menu. They work, and are listed under Settings, More pages. To bring one back, move its line into a module above. */
export const MORE: (View & { about: string })[] = [
  { label: "Blockers", href: `${D}/tickets/map`, about: "Which tickets hold up others. The ticket list also has a Blocked filter." },
  { label: "Backlog", href: `${D}/plans/backlog`, about: "Work and decisions kept for after launch." },
  { label: "Shortlist", href: `${D}/plans/shortlist`, about: "Firms that could be first customers." },
  { label: "Build progress, all apps", href: `${D}/development`, about: "How far each app is. Each app's own is under its Plan." },
];

type Has = { marketing?: false; progress?: false; careers?: true };
function app(slug: string, plan: string, marketing: string, name: string, short: string, mark: string, { connections = name, ...has }: Has & { connections?: string } = {}): AppTab {
  const q = `?app=${plan}`;
  const m = `?app=${marketing}`;
  return {
    key: slug, slug, plan, marketing, name, short, mark, connections, aka: [slug, storedKey(slug), plan, marketing],
    modules: [
      { label: "Overview", views: [{ label: "Summary", href: `${D}/${slug}` }, { label: "Users", href: `${D}/users${q}` }] },
      { label: "Tickets", views: [{ label: "List", href: `${D}/tickets${q}` }, { label: "Board", href: `${D}/tickets/board${q}` }] },
      one("Releases", `${D}/cicd${q}`, [`${D}/tickets/changes`]),
      ...(has.marketing === false ? [] : [{ label: "Marketing", views: [{ label: "Now", href: `${D}/marketing${m}`, at: [`${D}/marketing/activities`] }, { label: "YouTube", href: `${D}/marketing/youtube${m}` }, { label: "Instagram", href: `${D}/marketing/instagram${m}` }, { label: "Results", href: `${D}/marketing/analysis${m}`, at: [`${D}/marketing/members`] }, { label: "Promotions", href: `${D}/promotions${m}` }] }]),
      { label: "Plan", views: [{ label: "Plan", href: `${D}/plans${q}`, at: [`${D}/plans/market`] }, { label: "Pitch deck", href: `${D}/pitch/${plan}` }, ...(has.progress === false ? [] : [{ label: "Build progress", href: `${D}/development/${slug}` }])] },
      { label: "Finances", views: [{ label: "Money", href: `${D}/finances${q}` }, { label: "GST and audit", href: `${D}/finances/audit${q}` }] },
      { label: "Settings", views: [{ label: "Connections", href: `${D}/connections${q}` }, { label: "Emails", href: `${D}/emails${q}` }, ...(has.careers ? [{ label: "Careers", href: `${D}/careers` }] : [])] },
    ],
  };
}

export const APP_TABS: AppTab[] = [
  app("wonderworks", "works", "wonderworks", "WonderWorks", "Works", "/brands/wonderworks/wonderworks-mark.webp", { careers: true }),
  // It has no build tracker.
  app("waysofwise", "wise", "waysofwise", "The Ways of the Wise", "Wise", "/brands/waysofwise/mark.webp", { progress: false, connections: "Ways of Wise" }),
  app("wonderhome", "home", "wonderhome", "WonderHome", "Home", "/brands/wonderhome/mark.webp"),
  app("wondercreator", "creator", "wondercreator", "Wonder Creator", "Creator", "/brands/wondercreator/wondercreator-mark.webp"),
  app("wonderark", "ark", "wonderark", "WonderArk", "Ark", "/brands/wonderark/wonderark-mark.webp"),
  // Its marketing is on hold.
  app("wonderid", "id", "wonderid", "WonderID", "ID", "/brands/wonderid/wonderid-mark.webp", { marketing: false }),
];

export const TABS: Tab[] = [SHARED, ...APP_TABS];

/** The app an address or a record means, whichever of its names is used. Nothing for WonderApps itself: that is the Shared tab. */
export const appTab = (id: unknown): AppTab | null => (typeof id === "string" && APP_TABS.find((t) => t.aka.includes(id))) || null;

const pathOf = (href: string) => href.split("?")[0];
const covers = (v: View, path: string) => {
  const hits = [pathOf(v.href), ...(v.at ?? [])].filter((p) => path === p || (p !== D && path.startsWith(`${p}/`)));
  return Math.max(0, ...hits.map((p) => p.length));
};

export type Place = { tab: Tab; module?: Module; view?: View };
function within(tab: Tab, path: string): Place | null {
  const best = tab.modules.flatMap((module) => module.views.map((view) => ({ tab, module, view, n: covers(view, path) }))).sort((a, b) => b.n - a.n)[0];
  return best.n ? best : null;
}

/** The tab, module and view an address belongs to. A ticket, a deck or a tracker belongs to its app. */
export function whereIs(path: string, app?: string | null): Place {
  const settings = SHARED.modules.at(-1)!;
  if (MORE.some((x) => x.href === path)) return { tab: SHARED, module: settings, view: settings.views.at(-1) };
  const own = path.match(/^\/dashboard\/tickets\/([a-z]+)-\d+$/i) ?? path.match(/^\/dashboard\/(?:pitch|development)\/([\w-]+)$/) ?? path.match(/^\/dashboard\/([\w-]+)(?:\/[\w-]+)?$/);
  const tab = appTab(own?.[1].toLowerCase()) ?? appTab(app) ?? SHARED;
  // Careers belongs to one app only, so its address needs no app.
  return within(tab, path) ?? (tab === SHARED ? APP_TABS.map((t) => within(t, path)).find((p) => p) : null) ?? { tab };
}
