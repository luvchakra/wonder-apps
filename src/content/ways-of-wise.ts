import type { Startup } from "./types";

/**
 * The Ways of the Wise is advertised here but isn't part of the investor portfolio: it has no deep dive,
 * deck or tracker, so it has no `startup` document. The words and picture come from its own site.
 */
export const waysOfWise: Pick<Startup, "slug" | "name" | "url" | "tagline" | "accent" | "screens"> = {
  slug: "waysofwise",
  name: "The Ways of the Wise",
  url: "https://waysofwise.com/",
  tagline: "Little stories. Big wisdom.",
  accent: "#6d4a86",
  screens: [
    {
      src: "/screenshots/waysofwise/home-desktop.webp",
      alt: "The Ways of the Wise home page: 'Little stories. Big wisdom.' beside Baba & Baby, Whisker the cat, and Kaalu & Tara",
      kind: "desktop",
    },
  ],
};
