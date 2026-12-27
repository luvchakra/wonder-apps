import type { Startup } from "./types";

/** What the portfolio page shows of an app. An app without `deepDive` links to its own site instead. */
export type PortfolioApp = Pick<
  Startup,
  "slug" | "name" | "url" | "tagline" | "category" | "oneLiner" | "stage" | "geography" | "accent" | "screens" | "traction"
> & { deepDive: boolean };

/**
 * The Ways of the Wise is on the portfolio page but has no deep dive, deck, market figures or tracker yet, so
 * it has no `startup` document. The words, numbers and pictures come from its own site.
 */
export const waysOfWise: PortfolioApp = {
  slug: "waysofwise",
  name: "The Ways of the Wise",
  url: "https://waysofwise.com/",
  tagline: "Learning as fun as cartoons.",
  category: "Families · Stories for children",
  oneLiner:
    "Science, maths, English, computers, money and old wisdom, told as short animated stories that children enjoy and learn from. For ages 2 to 16, with no ads and no ad or analytics trackers.",
  stage: "Live product",
  geography: "Families · English, with some Hindi words",
  accent: "#6d4a86",
  traction: [
    { label: "Episodes", value: "269", note: "About five minutes each" },
    { label: "Series", value: "8", note: "From Whisker the cat to science, numbers and money" },
  ],
  deepDive: false,
  screens: [
    {
      src: "/screenshots/waysofwise/home-desktop.webp",
      alt: "The Ways of the Wise home page: 'Learning as fun as cartoons.' beside the friends from the maths, science and English series",
      kind: "desktop",
    },
    {
      src: "/screenshots/waysofwise/home-mobile.webp",
      alt: "The Ways of the Wise home page on a phone",
      kind: "mobile",
    },
  ],
};
