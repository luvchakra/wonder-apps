import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { POST } from "../../src/app/api/ticket-answer/route";
import type { Plans } from "../../src/lib/plans/schema";
import { openTicket, recordAnswer, ticketToken } from "../../src/lib/plans/ticket-answer";
import { buildTicketEmail } from "../../src/lib/plans/ticket-email";
import { lastAnswer, questionKey } from "../../src/lib/plans/ticket-question";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

type T = Plans["issues"][number];
const TO = "reader@example.invalid";
const data = { title: "Sample", app: "ark", who: "claude", status: "todo", pri: 1, next: "Move the tests" };
const ticket = (over: object = {}) => ({ ...data, id: "ark-01", version: 3, updatedAt: "2026-01-01T00:00:00Z", updatedBy: "t", ...over }) as T;
const rows = (over: object = {}) => json(200, [{ collection: "issues", id: "ark-01", data: { ...data, ...over }, version: 3, updated_at: "2026-01-01T00:00:00Z", updated_by: "t" }]);

const env = { ...process.env };
const realFetch = globalThis.fetch;
beforeEach(() => {
  Object.assign(process.env, { DASHBOARD_SESSION_SECRET: "s".repeat(40), TICKET_EMAIL_TO: TO, PROGRESS_WRITE_KEY: "test-key", NEWSLETTER_FROM: "WonderApps <news@example.invalid>" });
});
afterEach(() => {
  process.env = { ...env };
  globalThis.fetch = realFetch;
});
const serve = (...r: Response[]) => {
  const s = scriptedFetch(r);
  // Where the ticket email goes is asked first each time; nothing is saved there, so the setting decides.
  globalThis.fetch = ((u, i) => (String(u).endsWith("/rpc/email_read") ? Promise.resolve(json(200, { kinds: [], routes: [], sent: [], since: null })) : s.f(u, i))) as typeof fetch;
  return s.calls;
};
const saved = (calls: ReturnType<typeof serve>) => JSON.parse(calls.at(-1)?.body ?? "{}").p_patch.activity.at(-1);

test("an approval is saved as a comment that quotes what was approved", async () => {
  const calls = serve(rows(), rows(), json(200, 4));
  const r = await recordAnswer({ t: ticketToken(ticket(), TO), answer: "approve", note: "Go ahead" });
  assert.deepEqual(r, { ok: true, answer: "approve", id: "ark-01" });
  const a = saved(calls);
  assert.equal(a.kind, "comment");
  assert.equal(a.text, "Approved: “Move the tests”\nGo ahead");
  assert.match(a.by, /reader@example\.invalid \(from the ticket email\)/);
});

test("an answer to a wording that has changed is refused, but a comment still goes in", async () => {
  const t = ticketToken(ticket(), TO);
  const calls = serve(rows({ next: "Delete everything" }));
  assert.deepEqual(await recordAnswer({ t, answer: "approve" }), { ok: false, problem: "changed" });
  assert.equal(calls.length, 1);
  const more = serve(rows({ next: "Delete everything" }), rows({ next: "Delete everything" }), json(200, 4));
  assert.equal((await recordAnswer({ t, answer: "comment", note: "Wait" })).ok, true);
  assert.equal(saved(more).text, "Wait");
});

test("a ticket's own question replaces the next step, and a ticket for the reader to do has no yes or no", async () => {
  const own = { ask: "Clear the old accounts?", who: "you" };
  const calls = serve(rows(own), rows(own), json(200, 4));
  assert.equal((await recordAnswer({ t: ticketToken(ticket(own), TO), answer: "reject" })).ok, true);
  assert.equal(saved(calls).text, "Rejected: “Clear the old accounts?”");
  serve(rows({ who: "you" }));
  assert.deepEqual(await recordAnswer({ t: ticketToken(ticket({ who: "you" }), TO), answer: "approve" }), { ok: false, problem: "changed" });
});

test("a forged, expired or withdrawn link opens nothing", async () => {
  const calls = serve();
  const t = ticketToken(ticket(), TO) as string;
  assert.deepEqual(await openTicket(`${t}x`), { problem: "expired" });
  assert.deepEqual(await openTicket(""), { problem: "expired" });
  const now = Date.now;
  Date.now = () => now() + 15 * 24 * 60 * 60 * 1000;
  try {
    assert.deepEqual(await openTicket(t), { problem: "expired" });
  } finally {
    Date.now = now;
  }
  process.env.TICKET_EMAIL_TO = "someone.else@example.invalid";
  assert.deepEqual(await openTicket(t), { problem: "expired" });
  assert.equal(calls.length, 0);
});

test("a repeated tap is saved once, and an empty comment is refused", async () => {
  const activity = [{ at: "2026-01-02T00:00:00Z", by: TO, kind: "comment", text: "Approved: “Move the tests”" }];
  const calls = serve(rows({ activity }), rows());
  const t = ticketToken(ticket(), TO);
  assert.equal((await recordAnswer({ t, answer: "approve" })).ok, true);
  assert.deepEqual(await recordAnswer({ t, answer: "comment", note: "  " }), { ok: false, problem: "empty" });
  assert.equal(calls.length, 2);
  assert.equal(lastAnswer(ticket({ activity }))?.answer, "approve");
  assert.equal(lastAnswer(ticket({ activity, next: "Move the tests today" })), null);
});

const post = (fields: Record<string, string>, headers: Record<string, string> = {}, query = "") => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return POST(new Request(`https://example.test/api/ticket-answer${query}`, { method: "POST", body, headers }));
};

test("the page is sent back to itself; a form inside the email gets a message", async () => {
  const t = ticketToken(ticket(), TO) as string;
  serve(rows(), rows(), json(200, 4), rows(), rows(), json(200, 4), rows(), rows(), json(200, 4));
  const page = await post({ t, answer: "approve", q: questionKey(ticket()) });
  assert.equal(page.status, 303);
  assert.match(page.headers.get("location") ?? "", /^\/ticket-answer\?t=v1\..*&done=approve$/);

  const v2 = await post({ t, answer: "approve" }, { "AMP-Email-Sender": "news@example.invalid" });
  assert.equal(v2.headers.get("amp-email-allow-sender"), "news@example.invalid");
  assert.deepEqual(await v2.json(), { message: "Approved. Saved on ARK-01." });
  const v1 = await post({ t, answer: "reject" }, { origin: "https://mail.google.com" }, "?__amp_source_origin=news%40example.invalid");
  assert.equal(v1.headers.get("amp-access-control-allow-source-origin"), "news@example.invalid");

  const { result, logs } = await captureLogs(() => post({ t: "nonsense", answer: "approve" }, { "AMP-Email-Sender": "evil@example.invalid" }));
  assert.equal(result?.status, 303);
  assert.equal(result?.headers.get("amp-email-allow-sender"), null);
  assert.ok(!logs.includes("nonsense"));
});

test("the email offers a yes or no only where there is one, and says what was already answered", () => {
  const activity = [{ at: "2026-01-02T00:00:00Z", by: TO, kind: "comment", text: "Approved: “Move the tests”" }];
  const m = buildTicketEmail(
    { issues: [ticket({ activity }), ticket({ id: "ark-02", who: "you" })], businesses: [] },
    { edition: "morning", now: new Date("2026-01-04T04:00:00Z"), timeZone: "Asia/Kolkata", origin: "https://example.test", token: (t) => `tok-${t.id}` },
  );
  assert.match(m.html, /ticket-answer\?t=tok-ark-01&amp;a=approve/);
  assert.ok(!m.html.includes("tok-ark-02&amp;a=approve"));
  assert.match(m.html, /tok-ark-02&amp;a=comment/);
  assert.match(m.html, /You approved this on 2 Jan/);
  assert.equal(m.amp?.match(/value="approve"/g)?.length, 1);
  assert.equal(m.amp?.match(/value="comment"/g)?.length, 2);
});

test("a question on a low-priority ticket is still shown, until it is answered", () => {
  const many = Array.from({ length: 9 }, (_, i) => ticket({ id: `ark-${i + 10}`, pri: 0 }));
  const build = (over: object) => buildTicketEmail({ issues: [...many, ticket({ id: "ark-50", pri: 2, ask: "Remove it?", ...over })], businesses: [] }, { edition: "morning", now: new Date("2026-01-04T04:00:00Z"), timeZone: "Asia/Kolkata", origin: "https://example.test", token: () => "tok" });
  assert.match(build({}).text, /Also waiting for your yes or no\n\nARK-50 [\s\S]*Remove it\?[\s\S]*1 more open ticket/);
  assert.ok(!build({ activity: [{ at: "2026-01-02T00:00:00Z", by: TO, kind: "comment", text: "Rejected: “Remove it?”" }] }).text.includes("ARK-50"));
});
