import assert from "node:assert/strict";
import { test } from "node:test";
import { addComment, addTicket, saveEdit } from "../../src/lib/plans/store";
import { describeChange, nextNumber, remindersDue, sortTickets, ticketId, ticketText, type Ticket } from "../../src/lib/plans/tickets";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

const ME = "a@example.invalid";
const ticket = (over: Partial<Ticket> = {}): Ticket => ({ id: "app-01", version: 2, updatedAt: "2026-12-24T00:00:00Z", updatedBy: ME, title: "T", app: "app", who: "claude", status: "todo", ...over });
const row = (collection: string, id: string, data: object, version = 1) => ({ collection, id, data, version, updated_at: "2026-12-24T00:00:00Z", updated_by: ME });
const stored = (version = 2, over: object = {}) => [row("businesses", "app", { name: "App", order: 1 }), row("issues", "app-09", { title: "T", app: "app", who: "claude", status: "todo", ...over }, version)];
const input = { title: "New", app: "app", type: "bug" as const, pri: 0, severity: 1, who: "claude" as const, next: "", due: "", fix: "", why: "" };

async function withFetch<T>(script: Parameters<typeof scriptedFetch>[0], fn: () => Promise<T>) {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const s = scriptedFetch(script);
  const orig = globalThis.fetch;
  globalThis.fetch = s.f;
  try {
    return { result: (await captureLogs(fn)).result!, sent: s.calls.map((c) => JSON.parse(c.body!)) };
  } finally {
    globalThis.fetch = orig;
  }
}

test("numbers follow the highest one the app has used", () => {
  assert.equal(nextNumber("id", ["id-02", "id-11", "ark-40", "idx-90", "id-u8c1"]), 12);
  assert.equal(ticketId("ark", nextNumber("ark", [])), "ark-01");
  assert.equal(ticketId("ark", 100), "ark-100");
});

test("a new ticket takes the next number, and the one after if that was just taken", async () => {
  const { result, sent } = await withFetch([json(200, stored()), json(200, null), json(200, 1)], () => addTicket(input, ME));
  assert.deepEqual(result, { ok: true, id: "app-11" });
  assert.deepEqual(sent.slice(1).map((s) => [s.p_id, s.p_version]), [["app-10", 0], ["app-11", 0]]);
  assert.equal(sent[1].p_patch.status, "todo");
  assert.equal(sent[1].p_patch.activity[0].text, "Ticket created");
});

test("a ticket for an unknown app is refused, and nothing is written when the list can't be read", async () => {
  const unknown = await withFetch([json(200, stored())], () => addTicket({ ...input, app: "other" }, ME));
  assert.ok(!unknown.result.ok && unknown.result.status === 400);
  const down = await withFetch([json(500, {})], () => addTicket(input, ME));
  assert.ok(!down.result.ok && down.result.status === 502);
});

test("an edit records what changed; a stale one writes nothing", async () => {
  const change = { collection: "issues" as const, id: "app-09", version: 2, patch: { status: "done" as const, pri: 0 } };
  const ok = await withFetch([json(200, stored()), json(200, 3)], () => saveEdit(change, ME));
  assert.deepEqual(ok.result, { ok: true, version: 3 });
  const [a] = ok.sent[1].p_patch.activity;
  assert.deepEqual([a.kind, a.by, a.text], ["change", ME, "Status: To do → Done\nPriority: Normal → Urgent"]);
  const stale = await withFetch([json(200, stored(5))], () => saveEdit(change, ME));
  assert.ok(!stale.result.ok && stale.result.status === 409);
  assert.equal(stale.sent.length, 1);
});

test("a comment is added to the ticket as it is now, keeping earlier entries", async () => {
  const old = { at: "2026-12-24T00:00:00Z", by: ME, kind: "comment", text: "First" };
  const { result, sent } = await withFetch([json(200, stored(2)), json(200, null), json(200, stored(3, { activity: [old] })), json(200, 4)], () => addComment({ id: "app-09", text: "Second" }, ME));
  assert.deepEqual(result, { ok: true, version: 4 });
  assert.equal(sent[3].p_version, 3);
  assert.deepEqual(sent[3].p_patch.activity.map((a: { text: string }) => a.text), ["First", "Second"]);
});

test("a full ticket refuses a comment instead of dropping old ones", async () => {
  const activity = Array.from({ length: 40 }, () => ({ at: "", by: ME, kind: "comment", text: "x".repeat(3800) }));
  const { result } = await withFetch([json(200, stored(2, { activity }))], () => addComment({ id: "app-09", text: "More" }, ME));
  assert.ok(!result.ok && result.status === 413);
});

test("unchanged values add nothing to the history", () => {
  assert.equal(describeChange(ticket({ fix: undefined }), { fix: "", status: "todo", pri: 1, next: "", due: "", parked: false }), "");
});

test("the history says what each field was and what it became", () => {
  const text = describeChange(ticket({ next: "Old step", severity: 2 }), { severity: 0, parked: true, due: "2027-01-05", next: "New step", why: "x".repeat(900) });
  assert.deepEqual(text.split("\n").slice(0, 4), ["Severity: Minor → Critical", "Parked: No → Yes", "Due: No date → 2027-01-05", "Next step: “Old step” → “New step”"]);
  assert.ok(text.length < 500);
  assert.equal(describeChange(ticket({ ask: "Go ahead?" }), { ask: "" }), "Yes or no question: “Go ahead?” → empty");
  assert.equal(describeChange(ticket(), { severity: 1 }), "Severity: Not set → Major");
});

test("a change that can't be recorded in the history isn't saved", async () => {
  const activity = Array.from({ length: 50 }, () => ({ at: "", by: ME, kind: "comment", text: "x".repeat(3800) }));
  const { result, sent } = await withFetch([json(200, stored(2, { activity }))], () => saveEdit({ collection: "issues", id: "app-09", version: 2, patch: { pri: 0 } }, ME));
  assert.ok(!result.ok && result.status === 413);
  assert.equal(sent.length, 1);
});

test("open tickets come first, then urgent ones, then the most recently changed", () => {
  const l = [ticket({ id: "done", status: "done", pri: 0 }), ticket({ id: "old" }), ticket({ id: "new", updatedAt: "2026-12-25T00:00:00Z" }), ticket({ id: "urgent", pri: 0 })];
  assert.deepEqual(sortTickets(l).map((t) => t.id), ["urgent", "new", "old", "done"]);
  assert.deepEqual(sortTickets([ticket({ id: "parked", pri: 0, parked: true }), ticket({ id: "plain" }), ticket({ id: "minor", severity: 2 }), ticket({ id: "major", severity: 1 })]).map((t) => t.id), ["major", "minor", "plain", "parked"]);
  assert.deepEqual(sortTickets([ticket({ id: "none" }), ticket({ id: "later", due: "2027-02-01" }), ticket({ id: "soon", due: "2027-01-01" })], "due").map((t) => t.id), ["soon", "later", "none"]);
});

test("the copied text has the number, app and comments, and no email address", () => {
  const text = ticketText(ticket({ type: "feature", severity: 0, next: "Start", fix: "Do it", activity: [{ at: "2026-12-24T00:00:00Z", by: ME, kind: "comment", text: "Note" }, { at: "2026-12-24T00:00:00Z", by: ME, kind: "change", text: "Ticket created" }] }), "App");
  assert.equal(text, "APP-01: T\n\nApp: App\nType: Feature request\nPriority: Normal\nSeverity: Critical\nStatus: To do\n\nNext step:\nStart\n\nDetails:\nDo it\n\nComments:\n- Note");
});

test("a reminder is up from its day until it is cleared or the ticket is closed, parked or not", () => {
  const l = [
    ticket({ id: "app-01", remind: "2027-01-01", parked: true }),
    ticket({ id: "app-02", remind: "2026-12-30" }),
    ticket({ id: "app-03", remind: "2027-01-02" }),
    ticket({ id: "app-04", remind: "2026-12-30", status: "done" }),
    ticket({ id: "app-05", remind: "" }),
    ticket({ id: "app-06" }),
  ];
  assert.deepEqual(remindersDue(l, "2027-01-01").map((t) => t.id), ["app-02", "app-01"]);
  assert.equal(describeChange(ticket(), { remind: "2027-01-01" }), "Reminder: None → 2027-01-01");
  assert.equal(describeChange(ticket({ remind: "2027-01-01" }), { remind: "" }), "Reminder: 2027-01-01 → None");
});
