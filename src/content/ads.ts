/**
 * The site's own advertisements: a tool does the small job, an app does the big one behind it.
 * Every line says only what the product does today (its `startup` document is the reference): no user
 * counts, ratings, reviews or prices. `shot` names one of the product's own screenshots. WonderID has no ad while its marketing is on hold.
 */
export type AdId = "wonderhome" | "wonderworks" | "wondercreator" | "wonderark" | "waysofwise";

export const ads: Record<AdId, { headline: string; body: string; cta: string; shot: string }> = {
  wonderworks: {
    headline: "The photo was the easy part. Now find the job.",
    body: "WonderWorks searches real job sources, explains how each job fits you and prepares the application. The decisions stay yours.",
    cta: "Find jobs with WonderWorks",
    shot: "control-desktop",
  },
  wonderark: {
    headline: "Stock, jobs, customers and GST behind one login.",
    body: "WonderArk keeps every customer, item and invoice once, so each part of your business works from the same record.",
    cta: "See WonderArk",
    shot: "home-desktop",
  },
  wondercreator: {
    headline: "One picture is a start. See what it belongs to.",
    body: "Wonder Creator keeps your photos, thoughts and voice notes together, and helps you shape them into writing, carousels, images and video plans.",
    cta: "Open Wonder Creator",
    shot: "home-desktop",
  },
  wonderhome: {
    headline: "The school circular is scanned. Who remembers the date?",
    body: "Forward it to WonderHome and each date, fee and task becomes its own entry. It keeps track of meals, bills and repairs too.",
    cta: "See WonderHome",
    shot: "home-desktop",
  },
  waysofwise: {
    headline: "Homework sent. Time for a story.",
    body: "The Ways of the Wise makes short animated stories for ages 2 to 16: old wisdom, superstitions put to the test, and school subjects told as stories. No ads, and free to join.",
    cta: "Visit The Ways of the Wise",
    shot: "home-desktop",
  },
};

/**
 * The home page's tools in groups, each followed by a thin advert for one feature that fits them. A new
 * tool joins a group here. At most one advert between two groups.
 */
export const toolGroups: { id: string; tools: string[]; app: AdId; feature: string }[] = [
  {
    id: "forms",
    tools: ["photo-resizer", "signature-resizer", "compress-image-to-50kb", "compress-image-to-20kb"],
    app: "wonderworks",
    feature: "Résumé next? Pick from eight ATS-friendly templates, in PDF or Word.",
  },
  { id: "pictures", tools: ["compress-image", "compress-image-to-100kb"], app: "wondercreator", feature: "Turn your pictures into a carousel, with every version kept." },
  { id: "paperwork", tools: ["sign-pdf", "merge-pdf"], app: "wonderark", feature: "GST return figures that come straight from your sales." },
  { id: "household", tools: ["split-pdf", "jpg-to-pdf"], app: "wonderhome", feature: "Forward a school circular and every date and fee is tracked." },
];
/** The thin advert under the file box, on its own. */
export const lastStrip = { id: "stories", app: "waysofwise", feature: "Short animated stories for ages 2 to 16, with no ads." } as const;

/**
 * Adds tags so each app can see which page sent the visitor. They name the page, never the person.
 * The Ways of the Wise promises families no tracking, so its links carry none.
 */
export function adLink(url: string, page: string) {
  const link = new URL(url);
  if (link.hostname === "waysofwise.com") return link.href;
  link.searchParams.set("utm_source", "wonderapps");
  link.searchParams.set("utm_medium", "ad");
  link.searchParams.set("utm_campaign", page);
  return link.href;
}
