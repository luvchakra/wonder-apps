import assert from "node:assert/strict";
import { test } from "node:test";
import { ticketPrompt, withoutPrivate } from "../../src/lib/plans/ticket-prompt";
import type { Ticket } from "../../src/lib/plans/tickets";

const ME = "a@example.invalid";
const at = "2026-12-24T00:00:00Z";
const ticket = (over: Partial<Ticket> = {}): Ticket => ({ id: "ark-01", version: 2, updatedAt: at, updatedBy: ME, title: "T", app: "ark", who: "claude", status: "todo", ...over });

test("the prompt names the app, its repository, the work, the limits and how the ticket closes", () => {
  const p = ticketPrompt(ticket({ type: "bug", severity: 0, why: "It breaks", next: "Start", blockedBy: ["ark-02"], activity: [{ at, by: ME, kind: "comment", text: "Note" }, { at, by: ME, kind: "change", text: "Ticket created" }] }), "WonderArk", [ticket({ id: "ark-02", title: "Other" })]);
  for (const has of ["# Resolve ticket ARK-01: T", "Repository: wonder-ark.", "https://ark.wonderapps.biz", "It breaks", "## Next step\nStart", "- ARK-02: Other (To do)", "- 2026-12-24: Note", "Reproduce the problem first", '"Fixes ARK-01"', "## Don't"]) assert.ok(p.includes(has), has);
  assert.ok(!p.includes(ME) && !p.includes("Ticket created"));
  assert.ok(!/undefined|\n\n\n|## (Details|Pictures|Related)/.test(p));
});

test("a shared ticket belongs to this site, and an old ticket keeps only its newest comments", () => {
  const p = ticketPrompt(ticket({ id: "hub-01", app: "hub", activity: Array.from({ length: 20 }, (_, i) => ({ at, by: ME, kind: "comment" as const, text: `Note ${i + 1}.` })) }), "Shared", []);
  assert.ok(p.includes("Repository: wonder-apps.") && p.includes("the last 12 of 20") && p.includes("Note 20.") && !p.includes("Note 8."));
});

test("a picture is given as its private link", () => {
  const p = ticketPrompt(ticket({ activity: [{ at, by: ME, kind: "comment", text: "See", file: { id: "f1", name: "Screen" } }] }), "WonderArk", []);
  assert.ok(p.includes("- Screen: https://wonderapps.biz/api/dashboard/tickets/file/f1"));
});

test("addresses, phone numbers and keys are taken out, and ordinary words and links stay", () => {
  const key = ["sk", "a1".repeat(12)].join("_");
  assert.equal(withoutPrivate(`Mail x.y@mail.example, call +91 98765 43210, key ${key}`), "Mail [email address removed], call [phone number removed], key [key removed]");
  const plain = "connect@wonderapps.biz, https://wonderapps.biz/dashboard/tickets/ark-01, release-pipeline-for-all-apps-2026, PR 171, 28 December 2026 13:08";
  assert.equal(withoutPrivate(plain), plain);
});
