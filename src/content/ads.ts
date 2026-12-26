/**
 * The site's own advertisements: a tool does the small job, an app does the big one behind it.
 * Every line says only what the product does today (its `startup` document is the reference): no user
 * counts, ratings, reviews or prices. `shot` names one of the product's own screenshots. WonderID has no ad while its marketing is on hold.
 */
export type AdId = "wonderhome" | "wonderworks" | "wondercreator" | "wonderark";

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
};

/** The home page: each everyday job, the tools that do it, and the app behind it. */
export const jobs: { id: string; title: string; tools: string[]; app: AdId }[] = [
  { id: "forms", title: "Filling in an application form", tools: ["photo-resizer", "signature-resizer", "compress-image-to-50kb", "compress-image-to-20kb"], app: "wonderworks" },
  { id: "paperwork", title: "Sorting out office paperwork", tools: ["merge-pdf", "split-pdf", "sign-pdf"], app: "wonderark" },
  { id: "pictures", title: "Getting pictures ready to share", tools: ["compress-image", "compress-image-to-100kb"], app: "wondercreator" },
  { id: "household", title: "Dealing with papers at home", tools: ["jpg-to-pdf", "sign-pdf"], app: "wonderhome" },
];

/** Adds tags so each app can see which page sent the visitor. They name the page, never the person. */
export function adLink(url: string, page: string) {
  const link = new URL(url);
  link.searchParams.set("utm_source", "wonderapps");
  link.searchParams.set("utm_medium", "ad");
  link.searchParams.set("utm_campaign", page);
  return link.href;
}
