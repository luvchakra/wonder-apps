/**
 * Which products the public site shows. A hidden product keeps its content, deck, snapshots and
 * dashboard; it only leaves the public pages, and its addresses go to the home page.
 *
 * To show every product again, empty this list: `[]`. Nothing else needs to change.
 */
export const HIDDEN_PRODUCTS: readonly string[] = ["wonderid"];

/** Every product and the name copy uses for it. */
export const PRODUCT_NAMES: Readonly<Record<string, string>> = {
  wonderhome: "WonderHome",
  wonderjobs: "WonderJobs",
  wondercreator: "Wonder Creator",
  wonderark: "WonderArk",
  wonderid: "WonderID",
};

/** Addresses a product had under an earlier name. */
const FORMER_SLUGS: Readonly<Record<string, readonly string[]>> = { wonderid: ["wonderagent"] };

export const isPublic = (slug: string): boolean => !HIDDEN_PRODUCTS.includes(slug);

export const PUBLIC_SLUGS: readonly string[] = Object.keys(PRODUCT_NAMES).filter(isPublic);

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** "four", for copy that counts the products. */
export const countWord = (n: number): string => WORDS[n] ?? String(n);
/** "Four", to open a sentence. */
export const CountWord = (n: number): string => {
  const w = countWord(n);
  return w[0].toUpperCase() + w.slice(1);
};

/**
 * Portfolio-wide copy is written for the full set of products. This takes the hidden names out of
 * its lists ("A, B and C" becomes "A and B") and corrects its count of startups, markets or products.
 */
export function publicCopy(text: string, hidden: readonly string[] = HIDDEN_PRODUCTS): string {
  if (!hidden.length) return text;
  let out = text;
  for (const slug of hidden) {
    const name = PRODUCT_NAMES[slug];
    if (!name) continue;
    out = out
      .replace(new RegExp(`, ([^,]+?) (and|or) ${name}\\b`, "g"), " $2 $1")
      .replace(new RegExp(` · ${name}\\b`, "g"), "")
      .replace(new RegExp(`\\b${name}(, | · )`, "g"), "");
  }
  const total = Object.keys(PRODUCT_NAMES).length;
  const shown = total - hidden.length;
  const counted = "(?=(?: AI-native| software)? (?:startups|markets|products)\\b)";
  return out
    .replace(new RegExp(`\\b${countWord(total)}${counted}`, "g"), countWord(shown))
    .replace(new RegExp(`\\b${CountWord(total)}${counted}`, "g"), CountWord(shown));
}

/** Redirects that send a hidden product's public addresses, its deck file included, to the home page. */
export const hiddenRedirects = (hidden: readonly string[] = HIDDEN_PRODUCTS) =>
  hidden.flatMap((slug) => [
    ...[slug, ...(FORMER_SLUGS[slug] ?? [])].map((s) => ({ source: `/startups/${s}`, destination: "/", permanent: false })),
    { source: `/decks/${slug}/print`, destination: "/", permanent: false },
    { source: `/decks/${slug}-investor-deck.pdf`, destination: "/", permanent: false },
  ]);
