import { currentName } from "@/lib/app-key";

/**
 * Public copy never names the stack, vendors, code host or people behind a product. Tracker text
 * comes straight from each product's own files, so all of it passes through this on the server,
 * before it reaches a page or the public API.
 */
const RULES: [RegExp, string][] = [
  [/Razorpay\s*\+\s*Stripe/gi, "payment providers"],
  [/Razorpay|Stripe/gi, "payment provider"],
  [/Generated from the repository itself/gi, "Generated from the product's own build records"],
  [/(?:https?:\/\/)?(?:www\.|raw\.)?github(?:usercontent)?\.com\/\S*/gi, "the product's tracker"],
  [/GitHub Actions/gi, "automated checks"],
  [/GitHub/gi, "source control"],
  [/\brepositories\b/gi, "build records"],
  [/\b(?:repository|repo)\b/gi, "build record"],
  [/\b(?:Claude Code|Claude|Anthropic|OpenAI)\b/g, "AI provider"],
  [/\bNext\.js\b|\bReact\b|\bTailwind\b|\bTypeScript\b/g, "app framework"],
  [/\bGemini\b(?! Live)/g, "AI provider"],
  [/GoDaddy|Resend\b/g, "email provider"],
  [/Cloudflare|\bAWS\b/g, "hosting"],
  [/luvchakra/gi, "the owner"],
  [/Supabase|PostgreSQL|Postgres/gi, "database"],
  [/\bRLS\b|row[- ]level security/gi, "data isolation"],
  [/Vercel/gi, "hosting"],
  [/Playwright/gi, "browser"],
];

export function scrub(text: string): string;
export function scrub(text: string | undefined): string | undefined;
export function scrub(text: string | undefined) {
  if (!text) return text;
  return RULES.reduce((t, [re, to]) => t.replace(re, to), currentName(text));
}
