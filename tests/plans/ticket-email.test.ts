import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../../src/app/api/cron/tickets/route";
import type { Plans } from "../../src/lib/plans/schema";
import { MAX_TICKETS, buildTicketEmail } from "../../src/lib/plans/ticket-email";

type T = Plans["issues"][number];
const ticket = (over: Partial<T>): T => ({ id: "ark-01", version: 1, updatedAt: "2026-01-01T00:00:00Z", updatedBy: "t", title: "Sample", app: "ark", who: "claude", status: "todo", pri: 1, ...over }) as T;
const businesses = [{ id: "ark", name: "Sample App", order: 1 }] as unknown as Plans["businesses"];
const opts = { edition: "morning", now: new Date("2026-01-04T20:00:00Z"), timeZone: "Asia/Kolkata", origin: "https://example.test" } as const;
const build = (issues: T[], over = {}) => buildTicketEmail({ issues, businesses }, { ...opts, ...over });

test("urgent comes first, done is left out, and the day is India's", () => {
  const m = build([ticket({ id: "ark-01", title: "Normal one" }), ticket({ id: "ark-02", title: "Urgent one", pri: 0, who: "you" }), ticket({ id: "ark-03", title: "Finished", status: "done" })]);
  assert.ok(m.text.indexOf("Urgent one") < m.text.indexOf("Normal one"));
  assert.ok(!m.text.includes("Finished"));
  assert.match(m.text, /Monday,? 5 January/);
  assert.match(m.text, /2 open tickets: 1 urgent, 1 needing you/);
  assert.match(m.html, /https:\/\/example\.test\/dashboard\/tickets\/ARK-02/);
});

test("shows the next step, or what needs doing when there is none", () => {
  const m = build([ticket({ id: "ark-01", next: "Write the test", fix: "Old text" } as Partial<T>), ticket({ id: "ark-02", fix: "Do the thing" }), ticket({ id: "ark-03" })]);
  assert.match(m.text, /Claude’s next step: Write the test/);
  assert.ok(!m.text.includes("Old text"));
  assert.match(m.text, /Do the thing/);
  assert.match(m.text, /No next step written yet/);
});

test("parked tickets are left out, and severity breaks a tie on priority", () => {
  const m = build([ticket({ id: "ark-01", title: "Unset" }), ticket({ id: "ark-02", title: "Small", severity: 2 } as Partial<T>), ticket({ id: "ark-03", title: "Severe", severity: 0, due: "2026-01-09" } as Partial<T>), ticket({ id: "ark-04", title: "On hold", pri: 0, parked: true } as Partial<T>)]);
  assert.ok(!m.text.includes("On hold"));
  assert.deepEqual(m.text.match(/Unset|Small|Severe/g), ["Severe", "Unset", "Small"]);
  assert.match(m.text, /Critical severity · Due 9 Jan 2026/);
});

test("escapes ticket text in the HTML", () => {
  const m = build([ticket({ title: "<script>x</script>", fix: "a <b>\nc" })]);
  assert.ok(!m.html.includes("<script>"));
  assert.match(m.html, /a &lt;b&gt;<br>c/);
});

test("lists only the top tickets, says how many are left, and flags unreadable records", () => {
  const m = build(Array.from({ length: MAX_TICKETS + 2 }, (_, i) => ticket({ id: `ark-${i + 10}` })), { unreadable: 1 });
  assert.equal(m.text.match(/Claude’s next step/g)?.length, MAX_TICKETS);
  assert.match(m.text, /2 more open tickets on the portal/);
  assert.match(m.text, /1 record couldn’t be read/);
  assert.match(build([]).text, /No open tickets/);
});

test("the route needs its key and a recipient", async () => {
  const env = { ...process.env };
  const call = (auth?: string) => GET(new Request("https://example.test/api/cron/tickets", { headers: auth ? { authorization: auth } : {} }));
  const err = console.error;
  console.error = () => {};
  try {
    delete process.env.CRON_SECRET;
    delete process.env.TICKET_EMAIL_TO;
    assert.equal((await call()).status, 503);
    process.env.CRON_SECRET = "k".repeat(20);
    assert.equal((await call()).status, 401);
    assert.equal((await call(`Bearer ${"x".repeat(20)}`)).status, 401);
    assert.equal((await call(`Bearer ${"k".repeat(20)}`)).status, 503);
  } finally {
    console.error = err;
    process.env = env;
  }
});

test("the evening email lists the reminders that are up, by India's date, once each and parked ones too", () => {
  const issues = [
    ticket({ id: "ark-01", title: "Parked one", parked: true, remind: "2026-01-05", next: "Look again" }),
    ticket({ id: "ark-02", title: "Open one", pri: 0, remind: "2026-01-04" }),
    ticket({ id: "ark-03", title: "Not yet", remind: "2026-01-06" }),
  ];
  const m = build(issues, { edition: "evening" });
  assert.match(m.subject, /1 urgent, 2 open, 2 reminders$/);
  assert.ok(m.text.indexOf("Reminders") < m.text.indexOf("Open one"));
  assert.ok(m.text.indexOf("Parked one") < m.text.indexOf("Not yet"));
  assert.equal(m.text.match(/Open one/g)?.length, 1);
  assert.match(m.text, /Reminder for 5 Jan.*Parked/);
  assert.doesNotMatch(m.text, /Reminder for 6 Jan/);
  const morning = build(issues);
  assert.doesNotMatch(morning.text, /Reminder|Parked one/);
});

test("every reminder is listed, and the count of tickets left stays right", () => {
  const issues = Array.from({ length: MAX_TICKETS + 3 }, (_, i) => ticket({ id: `ark-${i + 10}`, ...(i < 2 && { remind: "2026-01-01" }) }));
  const m = build(issues, { edition: "evening" });
  assert.match(m.text, /1 more open ticket on the portal/);
  const none = build([ticket({ parked: true, remind: "2026-01-01" })], { edition: "evening" });
  assert.match(none.subject, /none open, 1 reminder$/);
});

test("the email says whose input the open tickets need, and on each ticket", () => {
  const m = build([ticket({ id: "ark-01", status: "lawyer", who: "pro" }), ticket({ id: "ark-02", status: "you", who: "you" }), ticket({ id: "ark-03", status: "customer", parked: true })]);
  assert.match(m.text, /Dependent: 1 on you, 1 on a lawyer\./);
  assert.match(m.text, /Dependent on lawyer/);
  assert.match(m.html, /Dependent on you/);
});
