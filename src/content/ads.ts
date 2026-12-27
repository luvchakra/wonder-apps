/**
 * The site's own advertisements: a tool does the small job, an app does the big one behind it.
 * Every line says only what the product does today (its `startup` document is the reference): no user
 * counts, ratings, reviews or prices. `mark` is the app's logo and `shot` names one of its own screenshots. WonderID has no ad while its marketing is on hold.
 */
export type AdId = "wonderhome" | "wonderworks" | "wondercreator" | "wonderark" | "waysofwise";

export const ads: Record<AdId, { headline: string; body: string; points: string[]; cta: string; mark: string; shot: string }> = {
  wonderworks: {
    headline: "The photo was the easy part. Now find the job.",
    body: "WonderWorks searches real job sources, explains how each job fits you and prepares the application. The decisions stay yours.",
    points: ["Jobs, internships, teaching jobs and scholarships, with the source named on each", "Eight ATS-friendly résumé templates, in PDF or Word", "A résumé, cover letter and answers prepared for each job", "Free courses with certificates"],
    cta: "Find jobs with WonderWorks",
    mark: "/brands/wonderworks/wonderworks-mark.webp",
    shot: "control-desktop",
  },
  wonderark: {
    headline: "Stock, jobs, customers and GST behind one login.",
    body: "WonderArk keeps every customer, item and invoice once, so each part of your business works from the same record.",
    points: ["Stock across warehouses, purchase and sales orders", "Field jobs with a crew calendar and signatures", "Accounts that post themselves, with GST return figures", "New customers found and scored, with the reason why"],
    cta: "See WonderArk",
    mark: "/brands/wonderark/wonderark-mark.webp",
    shot: "home-desktop",
  },
  wondercreator: {
    headline: "One picture is a start. See what it belongs to.",
    body: "Wonder Creator keeps your photos, thoughts and voice notes together, and helps you shape them into writing, carousels, images and video plans.",
    points: ["Photos, voice notes, PDFs and links in one library", "Every version kept, to compare or restore", "AI that suggests and leaves the choice to you", "Your own public page, with no likes and no ranking"],
    cta: "Open Wonder Creator",
    mark: "/brands/wondercreator/wondercreator-mark.webp",
    shot: "home-desktop",
  },
  wonderhome: {
    headline: "The school circular is scanned. Who remembers the date?",
    body: "Add it to WonderHome and each date, fee and task becomes its own entry. It keeps track of meals, bills and repairs too.",
    points: ["Meals, groceries, bills, school and repairs in one place", "Type to it, or talk hands-free", "Asks before anything important", "Eight languages, including Hindi and Marathi"],
    cta: "See WonderHome",
    mark: "/brands/wonderhome/mark.webp",
    shot: "home-desktop",
  },
  waysofwise: {
    headline: "Homework sent. Time for a story.",
    body: "The Ways of the Wise makes short animated stories for ages 2 to 16: old wisdom, superstitions put to the test, and school subjects told as stories. No ads, and free to join.",
    points: ["269 episodes of about five minutes", "Whisker the cat, Baba & Baby, and Kaalu & Tara", "English, with some Hindi words", "No ads, and no ad or analytics trackers"],
    cta: "Visit The Ways of the Wise",
    mark: "/brands/waysofwise/mark.webp",
    shot: "home-desktop",
  },
};

/**
 * The home page's card for each app, by public slug: what it does, three things worth knowing and a few facts.
 * WonderID's says only what its own public page says, because its marketing is on hold.
 */
export const cards: Record<string, { mark: string; body: string; points: string[]; facts: [string, string][] }> = {
  wonderhome: {
    mark: "/brands/wonderhome/mark.webp",
    body: "Bills, meals, school dates and repairs, kept by one assistant your whole family can talk to.",
    points: [
      "Add a school circular and every date and fee becomes its own entry",
      "Type, or talk hands-free while you cook",
      "Payments and deletions always wait for your yes",
    ],
    facts: [
      ["For", "Busy families"],
      ["Languages", "Eight, including Hindi and Marathi"],
      ["Works on", "iPhone, Android and web"],
    ],
  },
  wonderworks: {
    mark: "/brands/wonderworks/wonderworks-mark.webp",
    body: "One search across employers’ own career sites and job boards, with every match explained.",
    points: [
      "A résumé, cover letter and answers prepared for each job",
      "Free courses with certificates",
      "Practise with AI mock interviews",
    ],
    facts: [
      ["For", "Job seekers, students and teachers"],
      ["Covers", "Jobs, internships and scholarships"],
      ["Résumés", "Eight templates, in PDF or Word"],
    ],
  },
  wondercreator: {
    mark: "/brands/wondercreator/wondercreator-mark.webp",
    body: "Bring in your photos, notes and voice memos, see how they connect, and shape them into finished work.",
    points: [
      "AI suggests a direction and leaves the choice to you",
      "Every version kept, to compare or restore",
      "Your own public page, with no likes and no ranking",
    ],
    facts: [
      ["For", "Writers, photographers, filmmakers and musicians"],
      ["Makes", "Writing, carousels, images, audio and video plans"],
      ["Takes in", "Photos, voice notes, PDFs and links"],
    ],
  },
  wonderark: {
    mark: "/brands/wonderark/wonderark-mark.webp",
    body: "Customers, stock, field jobs and accounts work from the same record, so nothing is typed twice.",
    points: [
      "One stock count for every warehouse, order and return",
      "Sales and purchases post themselves to your books",
      "New customers found and scored, with the reason why",
    ],
    facts: [
      ["For", "Growing businesses"],
      ["Modules", "Discovery, Inventory, Service, CRM and Finance"],
      ["Tax", "GST return figures from real sales"],
    ],
  },
  wonderid: {
    mark: "/brands/wonderid/wonderid-mark.webp",
    body: "One governed directory for people, service accounts, API keys and AI agents.",
    points: [
      "Every identity has an owner and access it can justify",
      "Access requests with real approvals, never self-approved",
      "A record of how each access was used",
    ],
    facts: [
      ["For", "Security and identity teams"],
      ["Covers", "Human and non-human identities"],
      ["Works with", "The identity and HR systems you already run"],
    ],
  },
  waysofwise: {
    mark: "/brands/waysofwise/mark.webp",
    body: "Calm, short animated stories that leave children with one small lesson to keep.",
    points: [
      "Whisker the cat, Baba & Baby, and Kaalu & Tara",
      "Old wisdom, science, numbers and money",
      "No ads, and no ad or analytics trackers",
    ],
    facts: [
      ["For", "Ages 2 to 16"],
      ["Library", "8 series, 269 episodes of about five minutes"],
      ["Language", "English, with some Hindi words"],
    ],
  },
};

/** `feature` is the catchy line, `detail` one sentence more. `points` and the picture (`shot`) show where there is room. */
export type Strip = { app: AdId; feature: string; detail: string; points: string[]; shot: string };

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
      { tools: ["compress-image", "photo-resizer", "remove-background"], app: "wondercreator", feature: "More than one photo? Turn the set into a carousel.",
        detail: "Wonder Creator keeps your photos, notes and voice memos together and helps you shape them into finished work.",
        points: ["Writing, images, audio and video plans", "AI suggests, you decide", "Your own public page"],
        shot: "studio-desktop" },
      { tools: ["increase-image-size-in-kb", "picture-to-svg"], app: "wondercreator", feature: "Making the next version? Every one is kept, so you can go back.",
        detail: "In Wonder Creator you can compare or restore any version, and see what was made from what.",
        points: ["Photos, voice notes, PDFs and links together", "Change the format as you go", "Feedback with no likes or ranking"],
        shot: "publish-desktop" },
    ],
  },
  {
    id: "pdf",
    title: "PDF",
    rows: [
      { tools: ["merge-pdf", "split-pdf"], app: "wonderark", feature: "Sorting invoices by hand? Let every sale post itself to your books.",
        detail: "WonderArk posts sales and purchases to your accounts by itself, and opens the document behind every figure.",
        points: ["GST return figures from real sales", "Profit and loss, and cash flow", "Bank reconciliation with saved rules"],
        shot: "home-desktop" },
      { tools: ["jpg-to-pdf", "remove-pdf-password"], app: "wonderhome", feature: "Scanned a school circular? Add it to WonderHome and every date and fee is tracked.",
        detail: "If the school moves the date, WonderHome updates the same entry instead of adding a second one.",
        points: ["Meals, groceries and bills", "School, health and househelp", "Eight languages"],
        shot: "home-desktop" },
    ],
  },
  {
    id: "forms",
    title: "Forms and signatures",
    rows: [
      { tools: ["signature-resizer", "sign-pdf"], app: "wonderworks", feature: "Applying for a job? Eight ATS-friendly résumé templates, in PDF or Word.",
        detail: "Fill in one career profile. WonderWorks makes the résumé from it, and a cover letter for each job.",
        points: ["Every job match explained", "Applications tracked in one place", "Free courses with certificates"],
        shot: "home-desktop" },
      { tools: ["photo-with-name-and-date", "passport-photo-sheet"], app: "wonderworks", feature: "Photo ready? Search job boards and employers’ own career sites in one go.",
        detail: "WonderWorks removes the duplicates, names the source of every listing and explains how well it fits you.",
        points: ["Jobs, internships and scholarships", "Résumé and answers prepared for you", "You choose how much it handles"],
        shot: "control-desktop" },
    ],
  },
  {
    id: "chats",
    title: "Chats and emails",
    rows: [{ tools: ["whatsapp-chat-to-pdf", "email-to-pdf"], app: "wonderhome", feature: "Family plans buried in the chat? Tell one assistant, by text or voice.",
      detail: "WonderHome keeps meals, bills, school dates and repairs in one place, and asks before anything important.",
      points: ["Type, or talk hands-free", "A view made for children", "Private by default"],
      shot: "features-desktop" }],
  },
  {
    id: "business",
    title: "Money and business",
    rows: [{ tools: ["bank-statement-to-excel", "meesho-flipkart-label-crop"], app: "wonderark", feature: "Orders going out? See the stock of every warehouse in one place.",
      detail: "In WonderArk, purchases, sales orders and returns all update the same stock count.",
      points: ["Purchase and sales orders", "Crew calendar for field jobs", "Invoices and GST"],
      shot: "how-it-works-desktop" }],
  },
  {
    id: "jobs",
    title: "Jobs and resume",
    rows: [{ tools: ["resume-checker"], app: "wonderworks", feature: "Found the gaps? Get a résumé version made for that one job.",
      detail: "WonderWorks adds a cover letter and answers, all drafts for you to edit.",
      points: ["See why each job fits", "Practise with mock interviews", "People to learn and build with"],
      shot: "home-desktop" }],
  },
];
/** The last thin advert, under the file box: no category fits it yet. */
export const lastStrip: Strip = { app: "waysofwise", feature: "Paperwork done? Short animated stories for ages 2 to 16, with no ads.",
  detail: "Whisker the cat and friends, about five minutes each, with one small lesson to keep.",
  points: ["Old wisdom, science, numbers and money", "English, with some Hindi words", "No ad or analytics trackers"],
  shot: "home-desktop" };
