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

type Strip = { app: AdId; feature: string };

/**
 * The home page's tools by category, in rows of up to three. After each row comes a thin advert: one
 * catchy line about one live feature that fits the tools just above it, never the same line twice. A new
 * tool joins a row, or a new entry here makes a category: its title and its place in the ribbon follow.
 */
export const categories: { id: string; title: string; rows: ({ tools: string[] } & Strip)[] }[] = [
  {
    id: "photos",
    title: "Photos and images",
    rows: [
      { tools: ["compress-image", "photo-resizer"], app: "wondercreator", feature: "More than one photo? Turn the set into a carousel." },
      { tools: ["increase-image-size-in-kb", "picture-to-svg"], app: "wondercreator", feature: "Making the next version? Every one is kept, so you can go back." },
    ],
  },
  {
    id: "pdf",
    title: "PDF",
    rows: [
      { tools: ["merge-pdf", "split-pdf"], app: "wonderark", feature: "Sorting invoices by hand? Let every sale post itself to your books." },
      { tools: ["jpg-to-pdf", "remove-pdf-password"], app: "wonderhome", feature: "Scanned a school circular? Forward it and every date and fee is tracked." },
    ],
  },
  {
    id: "forms",
    title: "Forms and signatures",
    rows: [
      { tools: ["signature-resizer", "sign-pdf"], app: "wonderworks", feature: "Applying for a job? Eight ATS-friendly résumé templates, in PDF or Word." },
      { tools: ["photo-with-name-and-date", "passport-photo-sheet"], app: "wonderworks", feature: "Photo ready? Search job boards and employers’ own career sites in one go." },
    ],
  },
  {
    id: "chats",
    title: "Chats and emails",
    rows: [{ tools: ["whatsapp-chat-to-pdf", "email-to-pdf"], app: "wonderhome", feature: "Family plans buried in the chat? Tell one assistant, by text or voice." }],
  },
  {
    id: "business",
    title: "Money and business",
    rows: [{ tools: ["bank-statement-to-excel", "meesho-flipkart-label-crop"], app: "wonderark", feature: "Orders going out? See the stock of every warehouse in one place." }],
  },
  {
    id: "jobs",
    title: "Jobs and resume",
    rows: [{ tools: ["resume-checker"], app: "wonderworks", feature: "Found the gaps? Get a résumé version made for that one job." }],
  },
];
/** The last thin advert, under the file box: no category fits it yet. */
export const lastStrip: Strip = { app: "waysofwise", feature: "Paperwork done? Short animated stories for ages 2 to 16, with no ads." };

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
