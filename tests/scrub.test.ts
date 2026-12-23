import assert from "node:assert/strict";
import { test } from "node:test";
import { scrub } from "../src/lib/scrub";

test("tracker text loses the code host, stack, vendors and names", () => {
  const out = scrub("https://github.com/luvchakra/x/pull/1 on GitHub Actions; Supabase RLS, Vercel, Playwright, Next.js, GoDaddy. Generated from the repository itself: ok");
  assert.doesNotMatch(out, /luvchakra|github|supabase|\bRLS\b|vercel|playwright|next\.js|godaddy|repositor/i);
  assert.match(out, /Generated from the product's own build records: ok/);
});

test("ordinary words and product features stay", () => {
  const s = "Report reactions, Alexa and Gemini Live; WhatsApp intake";
  assert.equal(scrub(s), s);
  assert.equal(scrub(undefined), undefined);
});
