import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../../src/app/api/cron/tickets/route";
import { MAX_TICKETS, morningEmail, shorten, topTickets } from "../../src/lib/plans/morning-email";
import type { Ticket } from "../../src/lib/plans/tickets";
import { captureLogs } from "../careers/helpers";

const ticket = (id: string, over: object = {}): Ticket => ({ id, version: 1, updatedAt: "2026-12-24T00:00:00Z", updatedBy: "x", title: `Title ${id}`, app: "app", who: "claude", status: "todo", ...over });
const opts = { nameOf: () => "App", origin: "https://example.invalid", now: new Date("2026-12-25T02:30:00Z"), timeZone: "Asia/Kolkata" };

test("open tickets by priority, then severity, then what is under way; done ones never", () => {
  const list = [ticket("app-01"), ticket("app-02", { pri: 0, severity: 2 }), ticket("app-03", { pri: 0, severity: 0 }), ticket("app-04", { pri: 0, status: "done" }), ticket("app-05", { status: "doing" }), ticket("app-06", { pri: 2 })];
  assert.deepEqual(topTickets(list).map((t) => t.id), ["app-03", "app-02", "app-05", "app-01", "app-06"]);
  assert.equal(topTickets(Array.from({ length: 30 }, (_, i) => ticket(`app-${i}`))).length, MAX_TICKETS);
});

test("each ticket shows its next step, or what needs doing when none is written", () => {
  const m = morningEmail([ticket("app-01", { next: "Do <this>", fix: "Old" }), ticket("app-02", { fix: "Fix it", who: "you" }), ticket("app-03")], opts);
  assert.match(m.text, /Next step: Do <this>/);
  assert.ok(m.html.includes("Do &lt;this&gt;") && !m.html.includes("<this>"));
  assert.match(m.text, /Needs you: Fix it/);
  assert.match(m.text, /No next step written yet/);
  assert.equal(m.subject, "Top tickets, Friday 25 December: 1 needs you");
  assert.ok(m.html.includes("https://example.invalid/dashboard/tickets/APP-01"));
});

test("records that couldn't be read are mentioned, and an empty list says so", () => {
  assert.match(morningEmail([ticket("app-01")], { ...opts, unreadable: 2 }).text, /2 records couldn't be read/);
  assert.match(morningEmail([ticket("app-01", { status: "done" })], opts).subject, /^No open tickets/);
});

test("long steps end at a sentence or a word", () => {
  assert.equal(shorten("One two three. Four five six seven eight.", 25), "One two three.");
  assert.equal(shorten("alpha beta gamma delta", 12), "alpha beta…");
});

test("the route refuses callers without the secret, and won't send without a named recipient", async () => {
  process.env.CRON_SECRET = "0123456789abcdef";
  process.env.TICKETS_EMAIL_TO = "";
  process.env.DASHBOARD_ALLOWED_EMAILS = "a@example.invalid";
  const call = (auth: string) => captureLogs(() => GET(new Request("https://example.invalid/api/cron/tickets", { headers: { authorization: auth } })));
  assert.equal((await call("Bearer wrong")).result!.status, 401);
  const none = await call("Bearer 0123456789abcdef");
  assert.equal(none.result!.status, 503);
  assert.ok(!none.logs.includes("a@example.invalid"));
});
