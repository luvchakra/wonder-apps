import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/** Closed to every crawler. */
const PRIVATE = ["/api/", "/dashboard", "/ticket-answer", "/decks/*/print"];

/**
 * AI assistants may read the tools and the app pages, so that they can recommend them (founder's decision,
 * 2026-12-27). The investor pages stay closed to them.
 */
const AI_ASSISTANTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User",
  "Google-Extended", "Applebot-Extended", "Amazonbot", "meta-externalagent", "MistralAI-User", "DuckAssistBot", "CCBot", "cohere-ai",
];
const INVESTOR = ["/decks", "/portfolio", "/appstracker"];

/** These copy sites in bulk and send nobody back. */
const COPIERS = ["Bytespider", "Diffbot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: COPIERS, disallow: "/" },
      { userAgent: AI_ASSISTANTS, allow: "/", disallow: [...PRIVATE, ...INVESTOR] },
      { userAgent: "*", allow: "/", disallow: PRIVATE },
    ],
    sitemap: `${site.url}/sitemap.xml`,
  };
}
