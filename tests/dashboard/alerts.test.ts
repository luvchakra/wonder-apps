import assert from "node:assert/strict";
import { mock, test } from "node:test";
import nodemailer from "nodemailer";
import { progressAsOf } from "../../src/lib/content/load";
import { alertOnProblems, alertOnProgress } from "../../src/lib/dashboard/alerts";
import { signInEmail } from "../../src/lib/dashboard/sign-in-email";
import { ticketsUnreadEmail } from "../../src/lib/plans/ticket-email";

type Sent = { to: string[]; subject: string; html: string; text: string };
const sent: Sent[] = [];
mock.method(nodemailer, "createTransport", () => ({ sendMail: async (m: Sent) => void sent.push(m) }));
process.env.SMTP_PASS = "test";
process.env.DASHBOARD_ALLOWED_EMAILS = "admin@example.invalid";

test("a tracker that can't be read emails the admins, naming only the product that failed", async () => {
  sent.length = 0;
  const failed = await alertOnProgress([{ slug: "a", ok: true }, { slug: "b", ok: false, error: "table <Modules> missing" }], { a: "App A", b: "App B" });
  assert.equal(failed, true);
  assert.deepEqual(sent[0].to, ["admin@example.invalid"]);
  assert.match(sent[0].subject, /progress figures: today's reading had 1 problem, \d+ \w+, \d\d:\d\d:\d\d$/);
  assert.match(sent[0].html, /App B: table &lt;Modules&gt; missing/);
  assert.doesNotMatch(sent[0].text, /App A/);
});

test("nothing is sent when every tracker was read", async () => {
  sent.length = 0;
  assert.equal(await alertOnProgress([{ slug: "a", ok: true }], {}), false);
  assert.equal(sent.length, 0);
});

test("the collection alert keeps its own words", async () => {
  sent.length = 0;
  await alertOnProblems({ products: [{ slug: "a", status: "unreachable" }] } as unknown as Parameters<typeof alertOnProblems>[0], { a: "App A" });
  assert.match(sent[0].subject, /^WonderApps dashboard: today's collection had 1 problem, \d+ \w+, \d\d:\d\d:\d\d$/);
  assert.match(sent[0].text, /App A: database unreachable/);
});

test("the footer date is the oldest product reading, so one that failed holds it back", () => {
  assert.equal(progressAsOf(["2026-01-05", "2026-01-03", "2026-01-05"]), "3 January 2026");
});

test("emails that repeat never share a subject, so Gmail doesn't fold the second one away", async () => {
  const at = (s: string) => new Date(`2026-01-05T06:30:${s}Z`);
  for (const subject of [(d: Date) => signInEmail("https://example.test", d).subject, (d: Date) => ticketsUnreadEmail("https://example.test", d, "Asia/Kolkata").subject]) {
    assert.match(subject(at("05")), /, 5 Jan, 12:00:05$/);
    assert.notEqual(subject(at("05")), subject(at("06")));
  }
});
