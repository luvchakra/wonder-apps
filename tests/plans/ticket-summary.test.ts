import assert from "node:assert/strict";
import { test } from "node:test";
import { moveTo, STANDS, standOf, standsWith, summarize, summaryText, type Stand } from "../../src/lib/plans/ticket-summary";
import { statusText, type Ticket } from "../../src/lib/plans/tickets";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const change = (at: string, text: string) => ({ at, by: "a@example.invalid", kind: "change" as const, text });
const t = (id: string, over: Partial<Ticket> = {}): Ticket => ({ id, version: 1, updatedAt: "2026-12-24T00:00:00Z", updatedBy: "a@example.invalid", title: id, app: id.split("-")[0], who: "claude", status: "todo", ...over });
const APPS = [{ id: "aa", name: "A" }, { id: "bb", name: "B" }, { id: "cc", name: "No tickets" }];

test("each ticket counts once, and the counts add up", () => {
  const all = [
    t("aa-1", { who: "you", severity: 0, activity: [change("2026-12-24T01:00:00Z", "Ticket created")] }),
    t("aa-2", { who: "both", status: "waiting", parked: true }),
    t("aa-3", { status: "doing", blockedBy: ["aa-1"] }),
    t("bb-1", { status: "done", who: "you", severity: 0, parked: true, activity: [change("2026-12-20T00:00:00Z", "Ticket created"), change("2026-12-24T02:00:00Z", "Priority: Low → Normal\nStatus: To do → Done")] }),
    t("bb-2", { status: "waiting", who: "both", pri: 0 }),
  ];
  const s = summarize(all, APPS, NOW);
  assert.deepEqual(s.total, { todo: 1, doing: 1, waiting: 1, you: 0, lawyer: 0, accountant: 0, company: 0, customer: 0, check: 0, parked: 1, done: 1 });
  assert.deepEqual(s.apps.map((a) => a.id), ["aa", "bb"]);
  assert.deepEqual([s.open, s.blocked, s.youParked, s.added, s.closed], [4, 1, 1, 1, 1]);
  assert.deepEqual(s.you.map((x) => x.id), ["bb-2", "aa-1"]);
  assert.deepEqual(s.critical.map((x) => x.id), ["aa-1"]);
  assert.equal(summaryText(s), "4 tickets are open and 1 is done. Of the open ones, 1 is in progress, 1 is waiting on the app itself, 1 hasn't started and 1 is parked. 1 ticket is blocked by another ticket. In the last 24 hours, 1 was added and 1 was closed.");
});

test("a card lands in the column it was moved to, wherever it came from", () => {
  for (const from of [t("aa-1"), t("aa-1", { parked: true }), t("aa-1", { status: "done", parked: true })])
    for (const to of Object.keys(STANDS) as Stand[]) assert.equal(standOf({ ...from, ...moveTo(from, to) }), to);
});

test("the summary says whose input the tickets need, and only then", () => {
  const s = summarize([t("aa-1", { status: "lawyer" }), t("aa-2", { status: "you" }), t("aa-3", { status: "you" }), t("aa-4", { status: "check", parked: true }), t("aa-5")], [{ id: "aa", name: "A" }]);
  assert.deepEqual([s.total.lawyer, s.total.you, s.total.check, s.total.parked], [1, 2, 0, 1]);
  assert.match(summaryText(s), /depend on someone or something else: 2 on you, 1 on a lawyer\./);
  assert.deepEqual(standsWith(s.total), ["todo", "doing", "waiting", "you", "lawyer", "parked", "done"]);
});

test("a parked ticket still says whose input it needs", () => {
  assert.equal(statusText(t("aa-1", { status: "accountant", parked: true })), "Parked, dependent on accountant");
  assert.equal(statusText(t("aa-1", { status: "todo", parked: true })), "Parked");
  assert.equal(statusText(t("aa-1", { status: "done", parked: true })), "Done");
});
