/**
 * The dashboard's menu: six entries, each with its pages. A page that has a close companion
 * (YouTube and Instagram) is one entry here, and the two are switched on the page itself.
 * Addresses never change with the menu: emails, the app projects and scheduled checks link to them.
 */
export type MenuPage = { label: string; href: string; also?: { label: string; href: string }[] };
export type MenuSection = { label: string; href: string; pages: MenuPage[] };

const page = (label: string, ...views: [href: string, label: string][]): MenuPage => ({
  label,
  href: views[0][0],
  also: views.length > 1 ? views.map(([href, l]) => ({ href, label: l })) : undefined,
});
const section = (label: string, pages: MenuPage[]): MenuSection => ({ label, href: pages[0].href, pages });

/** Where "Numbers" starts. The other apps' pages are switched on the page. */
export const NUMBERS = "/dashboard/wonderapps";

export const MENU: MenuSection[] = [
  { label: "Home", href: "/dashboard", pages: [] },
  section("Tickets", [
    page("List", ["/dashboard/tickets", "List"]),
    page("Board", ["/dashboard/tickets/board", "Board"]),
    page("Blockers", ["/dashboard/tickets/map", "Blockers"]),
    page("Changes", ["/dashboard/tickets/changes", "Changes"]),
  ]),
  section("Apps", [
    page("Numbers", [NUMBERS, "Numbers"]),
    page("Releases", ["/dashboard/cicd", "Releases"]),
    page("Build progress", ["/dashboard/development", "Build progress"]),
  ]),
  section("Marketing", [
    page("Overview", ["/dashboard/marketing", "Overview"]),
    page("Activities", ["/dashboard/marketing/activities", "Activities"]),
    page("Channels", ["/dashboard/marketing/youtube", "YouTube"], ["/dashboard/marketing/instagram", "Instagram"]),
    page("Results", ["/dashboard/marketing/analysis", "Reach"], ["/dashboard/marketing/members", "New members"]),
    page("Promotions", ["/dashboard/promotions", "Promotions"]),
    page("Plan and rules", ["/dashboard/marketing/plan", "Plan"], ["/dashboard/marketing/controls", "Rules"]),
  ]),
  section("Plans", [
    page("Go live", ["/dashboard/plans", "Go live"]),
    page("Go to market", ["/dashboard/plans/market", "Messages and prices"], ["/dashboard/plans/shortlist", "Shortlist"]),
    page("Pitch decks", ["/dashboard/pitch", "Pitch decks"]),
    page("Documents", ["/dashboard/plans/documents", "Documents"]),
    page("Backlog", ["/dashboard/plans/backlog", "Backlog"]),
  ]),
  section("Settings", [
    page("Connections", ["/dashboard/connections", "Connections"]),
    page("Emails", ["/dashboard/emails", "Addresses"], ["/dashboard/newsletter", "Newsletter"]),
    page("Careers", ["/dashboard/careers", "Careers"]),
  ]),
];

const ALL = MENU.flatMap((s) => s.pages.flatMap((p) => (p.also ?? [p]).map((v) => ({ section: s, page: p, href: v.href }))));

/** The entry, page and view an address belongs to. Pages below another one (a ticket) belong to it. */
export function whereIs(path: string): { section: MenuSection; page?: MenuPage; href?: string } | null {
  if (path === "/dashboard") return { section: MENU[0] };
  const hit = ALL.filter((x) => path === x.href || path.startsWith(`${x.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  if (hit) return hit;
  // What is left directly under /dashboard is an app's numbers.
  return /^\/dashboard\/[^/]+$/.test(path) ? { ...ALL.find((x) => x.href === NUMBERS)!, href: path } : null;
}
