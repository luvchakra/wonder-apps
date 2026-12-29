/**
 * Each product keeps one colour everywhere on the dashboard (colour follows the entity).
 * Six clearly different hues that also differ in brightness: every pair stays apart for
 * people who are colour-blind too (OKLab distance of 12 or more, 22 in full colour), and each
 * has at least 3:1 contrast on the #1a1a19 card. `tests/dashboard/colors.test.ts` checks it.
 */
export const APP_COLORS: Record<string, string> = {
  // This site itself, which is never in a chart with the apps.
  wonderapps: "#c3c2b7",
  wonderhome: "#12c372",
  wonderworks: "#dfb9fc",
  wondercreator: "#f233b4",
  wonderark: "#1387fe",
  wonderid: "#c65d26",
  waysofwise: "#f8d624",
};
export const appColor = (slug: string) => APP_COLORS[slug] ?? "#1387fe";

/** The same hues for white paper (the newsletter), where yellow and lilac would hardly show. */
const ON_WHITE: Record<string, string> = { wonderapps: "#6b6a64", wonderhome: "#0b8f52", wonderworks: "#8250df", wondercreator: "#d01c98", wonderark: "#1270d8", wonderid: "#b9521c", waysofwise: "#a67c00" };
export const appColorOnWhite = (slug: string) => ON_WHITE[slug] ?? "#1270d8";

/** The parts of one app's chart, in this order. */
export const SERIES_COLORS = ["#1387fe", "#f8d624", "#f233b4", "#12c372", "#c65d26", "#dfb9fc", "#6fdfe8", "#e5484d"];
