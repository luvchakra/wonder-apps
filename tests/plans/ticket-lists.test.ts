import assert from "node:assert/strict";
import { test } from "node:test";
import { edit, newList } from "../../src/lib/plans/schema";
import { COLUMNS, filterTickets, inWords, parseView, sortView, toggle, viewQuery, without } from "../../src/lib/plans/ticket-lists";
import type { Ticket } from "../../src/lib/plans/tickets";

const ctx = { apps: [{ id: "one", name: "Zebra" }, { id: "two", name: "Apple" }], today: "2027-01-10" };
const ticket = (t: Partial<Ticket>) => ({ id: "one-1", title: "T", app: "one", who: "claude", status: "todo", version: 1, updatedAt: "2027-01-10T06:00:00Z", updatedBy: "x", ...t }) as Ticket;
const said = (n: number) => Array.from({ length: n }, () => ({ at: "", by: "", kind: "comment" as const, text: "" }));
const LIST = [
  ticket({ id: "one-1", title: "Beta", pri: 0, severity: 0, who: "both", status: "you", due: "2027-01-08", type: "bug", activity: said(6) }),
  ticket({ id: "one-2", title: "alpha", pri: 2, severity: 2, who: "pro", status: "lawyer", due: "2027-01-15", updatedAt: "2027-01-05T06:00:00Z", activity: said(1) }),
  ticket({ id: "one-10", title: "Gamma", parked: true, status: "you", who: "you", updatedAt: "2026-11-01T06:00:00Z" }),
  ticket({ id: "two-1", title: "Delta", app: "two", status: "done", type: "task", blockedBy: ["one-1"] }),
  ticket({ id: "two-2", title: "Echo", app: "two", severity: 1, due: "2027-03-01", blockedBy: ["one-1"] }),
];
const view = (query = "") => parseView(new URLSearchParams(query), ctx);
const ids = (query: string, q = "") => sortView(filterTickets(LIST, view(query), q, ctx), view(query).sort, ctx).map((t) => t.id);

test("every column filters", () => {
  assert.deepEqual(ids(""), ["one-1", "two-2", "one-2", "one-10"]);
  assert.deepEqual(ids("number=ONE-1"), ["one-1", "one-10"]);
  assert.deepEqual(ids("", "alph"), ["one-2"]);
  assert.deepEqual(ids("apps=two&status=all"), ["two-2", "two-1"]);
  assert.deepEqual(ids("app=two"), ["two-2"]);
  assert.deepEqual(ids("type=bug,none"), ["one-1", "two-2", "one-2", "one-10"]);
  assert.deepEqual(ids("priority=0,2"), ["one-1", "one-2"]);
  assert.deepEqual(ids("severity=none"), ["one-10"]);
  assert.deepEqual(ids("status=you,lawyer"), ["one-1", "one-2"], "a parked ticket is Parked, whoever it needs");
  assert.deepEqual(ids("status=parked"), ["one-10"]);
  assert.deepEqual(ids("status=blocked"), ["two-2"]);
  assert.deepEqual(ids("status=active"), ["one-1", "two-2", "one-2"]);
  assert.deepEqual(ids("owner=you"), ["one-1", "one-10"]);
  assert.deepEqual(ids("due=late"), ["one-1"]);
  assert.deepEqual(ids("due=week"), ["one-2"]);
  assert.deepEqual(ids("due=any"), ["one-1", "two-2", "one-2"]);
  assert.deepEqual(ids("due=none"), ["one-10"]);
  assert.deepEqual(ids("comments=many"), ["one-1"]);
  assert.deepEqual(ids("updated=today"), ["one-1", "two-2"]);
  assert.deepEqual(ids("updated=older"), ["one-10"]);
});

test("every column sorts both ways, with empty ones last", () => {
  assert.deepEqual(ids("sort=number"), ["one-1", "one-2", "one-10", "two-2"]);
  assert.deepEqual(ids("sort=-number"), ["two-2", "one-10", "one-2", "one-1"]);
  assert.deepEqual(ids("sort=title"), ["one-2", "one-1", "two-2", "one-10"]);
  assert.deepEqual(ids("sort=apps"), ["two-2", "one-1", "one-2", "one-10"]);
  assert.deepEqual(ids("sort=due"), ["one-1", "one-2", "two-2", "one-10"]);
  assert.deepEqual(ids("sort=-due"), ["two-2", "one-2", "one-1", "one-10"]);
  assert.deepEqual(ids("sort=-severity"), ["one-2", "two-2", "one-1", "one-10"]);
  assert.deepEqual(ids("sort=updated").at(-1), "one-10");
  assert.deepEqual(ids("sort=-comments").slice(0, 2), ["one-1", "one-2"]);
  for (const c of COLUMNS) for (const way of ["", "-"]) assert.equal(ids(`status=all&sort=${way}${c.key}`).length, LIST.length, c.key);
});

test("a view survives its address, and two equal views have the same one", () => {
  const full = "apps=one,two&due=late&number=one&priority=0,1&sort=-due&status=doing,you";
  const parsed = view(full);
  assert.deepEqual(view(viewQuery(parsed)), parsed);
  assert.equal(viewQuery(view("status=you,doing&priority=1,0")), viewQuery(view("priority=0,1&status=doing,you")));
  assert.equal(viewQuery(view("status=open")), "");
  assert.equal(viewQuery(view("status=nonsense&sort=nope&priority=9&apps=ghost&constructor=1")), "", "unknown parts are left out");
});

test("ticking a status leaves Open, and unticking the last one brings it back", () => {
  const one = toggle(view(), "status", "you");
  assert.deepEqual(one.picked.status, ["you"]);
  assert.deepEqual(toggle(one, "status", "doing").picked.status, ["you", "doing"]);
  assert.deepEqual(toggle(one, "status", "you").picked.status, ["open"]);
  assert.deepEqual(toggle(toggle(view(), "priority", "0"), "priority", "0").picked.priority, []);
});

test("what is in use is said in words, and each part can be taken off", () => {
  const v = view("priority=0,2&apps=two&sort=-due");
  assert.deepEqual(inWords(v, ctx).map((w) => w.text), ["App: Apple", "Priority: Urgent, Low", "Sorted by due, latest first"]);
  assert.deepEqual(inWords(view("sort=title"), ctx).map((w) => w.text), ["Sorted by ticket, A to Z"]);
  assert.equal(viewQuery(inWords(v, ctx).reduce((left, w) => without(left, w.key), v)), "");
  assert.deepEqual(inWords(view("status=blocked"), ctx), []);
});

test("a saved list needs a name, and only its own fields can change", () => {
  assert.ok(newList.safeParse({ name: "Mine", query: "status=you", q: "" }).success);
  assert.equal(newList.safeParse({ name: "  ", query: "", q: "" }).success, false);
  const at = { collection: "lists", id: "l-1", version: 1 };
  assert.ok(edit.safeParse({ ...at, patch: { removed: true } }).success);
  assert.equal(edit.safeParse({ ...at, patch: { owner: "x" } }).success, false);
});
