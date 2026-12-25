import assert from "node:assert/strict";
import { test } from "node:test";
import { moveTo, STANDS, standOf, summarize, summaryText, type Stand } from "../../src/lib/plans/ticket-summary";
import type { Ticket } from "../../src/lib/plans/tickets";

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
  assert.deepEqual(s.total, { todo: 1, doing: 1, waiting: 1, lawyer: 0, parked: 1, done: 1 });
  assert.deepEqual(s.apps.map((a) => a.id), ["aa", "bb"]);
  assert.deepEqual([s.open, s.blocked, s.youParked, s.added, s.closed], [4, 1, 1, 1, 1]);
  assert.deepEqual(s.you.map((x) => x.id), ["bb-2", "aa-1"]);
  assert.deepEqual(s.critical.map((x) => x.id), ["aa-1"]);
  assert.equal(summaryText(s), "4 tickets are open and 1 is done. Of the open ones, 1 is in progress, 1 is waiting for someone, 1 hasn't started and 1 is parked. 1 ticket is blocked by another ticket. In the last 24 hours, 1 was added and 1 was closed.");
});

test("a card lands in the column it was moved to, wherever it came from", () => {
  for (const from of [t("aa-1"), t("aa-1", { parked: true }), t("aa-1", { status: "done", parked: true })])
    for (const to of Object.keys(STANDS) as Stand[]) assert.equal(standOf({ ...from, ...moveTo(from, to) }), to);
});

test("a ticket that depends on a lawyer is counted on its own", () => {
  const s = summarize([t("aa-1", { status: "lawyer" }), t("aa-2")], [{ id: "aa", name: "A" }]);
  assert.equal(s.total.lawyer, 1);
  assert.match(summaryText(s), /0 are waiting for someone, 1 depends on a lawyer, 1 hasn't started/);
});
