import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildNewsletter } from "../../src/lib/dashboard/newsletter";
import { lastCompleteWeek } from "../../src/lib/dashboard/window";
import type { Plans } from "../../src/lib/plans/schema";
import { buildTicketEmail } from "../../src/lib/plans/ticket-email";

// Gmail can hold an email's pictures back behind a "show images" warning, so ours load nothing and hide nothing.
const LOADS_OR_HIDES = /<(img|amp-img|picture|video|iframe|link)\b|url\(|\bbackground=|display:\s*none|visibility:\s*hidden/i;
const now = new Date("2026-01-04T20:00:00Z");

test("the newsletter loads no pictures and hides no text", () => {
  const n = buildNewsletter({ snaps: {}, w: lastCompleteWeek("Asia/Kolkata", now), cadence: "weekly", names: {}, progress: null });
  assert.doesNotMatch(n.html, LOADS_OR_HIDES);
  assert.match(n.html, />WonderApps</);
});

test("the ticket email loads no pictures and hides no text, in both its versions", () => {
  const issue = { id: "ark-01", version: 1, updatedAt: "2026-01-01T00:00:00Z", updatedBy: "t", title: "Sample", app: "ark", who: "you", status: "todo", pri: 0 } as Plans["issues"][number];
  const m = buildTicketEmail({ issues: [issue], businesses: [] }, { edition: "morning", now, timeZone: "Asia/Kolkata", origin: "https://example.test", token: () => "t" });
  assert.doesNotMatch(m.html, LOADS_OR_HIDES);
  assert.ok(m.amp);
  // AMP requires this exact rule in its head; its own script lifts it.
  assert.doesNotMatch(m.amp.replace("<style amp4email-boilerplate>body{visibility:hidden}</style>", ""), LOADS_OR_HIDES);
});

test("the contact, sign-in and alert emails load no pictures and hide no text", () => {
  for (const f of ["src/lib/contact-email.ts", "src/lib/dashboard/sign-in-email.ts", "src/lib/dashboard/alerts.ts", "src/lib/notices/email.ts"]) {
    assert.doesNotMatch(readFileSync(f, "utf8"), LOADS_OR_HIDES, f);
  }
});
