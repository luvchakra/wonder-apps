import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SiteCopySchema } from "@/lib/content/schema";

const docs = JSON.parse(readFileSync("supabase/seed/content.json", "utf8")) as { kind: string; slug: string; data: object }[];
const main = docs.find((d) => d.kind === "site" && d.slug === "main")!.data;
const withUrl = (url: string) => SiteCopySchema.safeParse({ ...main, support: { text: "Found this useful?", label: "Support us", url } }).success;

test("the support line is optional and leads only to a Razorpay-hosted page", () => {
  assert.ok(SiteCopySchema.safeParse({ ...main, support: undefined }).success);
  assert.ok(withUrl("https://pages.razorpay.com/wonderapps"));
  assert.ok(withUrl("https://rzp.io/rzp/AbC123"));
  for (const url of ["", "http://pages.razorpay.com/x", "https://pages.razorpay.com", "https://pages.razorpay.com.evil.example/x", "https://evil.example/pages.razorpay.com/x", "javascript:alert(1)"]) assert.ok(!withUrl(url), url);
});
