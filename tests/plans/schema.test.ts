import assert from "node:assert/strict";
import { test } from "node:test";
import { edit, parseImport, withApproval } from "../../src/lib/plans/schema";
import { toItems } from "../../src/lib/plans/items";

const at = { id: "e2e-1", version: 3 };

test("only the listed fields of a known collection can be changed", () => {
  assert.ok(edit.safeParse({ ...at, collection: "tasks", patch: { status: "done" } }).success);
  for (const bad of [
    { ...at, collection: "tasks", patch: { status: "nope" } },
    { ...at, collection: "tasks", patch: { phase: "x" } },
    { ...at, collection: "tasks", patch: {} },
    { ...at, collection: "keys", patch: { items: [] } },
    { ...at, version: 0, collection: "tasks", patch: { status: "done" } },
    { ...at, id: "../x", collection: "tasks", patch: { status: "done" } },
    { ...at, collection: "drafts", patch: { body: "" } },
  ])
    assert.equal(edit.safeParse(bad).success, false, JSON.stringify(bad));
});

test("changing approved words puts them back to waiting, unless approved in the same step", () => {
  assert.deepEqual(withApproval({ ...at, collection: "drafts", patch: { body: "New words" } }).patch, { body: "New words", status: "pending" });
  assert.deepEqual(withApproval({ ...at, collection: "prices", patch: { amount: "2" } }).patch, { amount: "2", status: "pending" });
  assert.deepEqual(withApproval({ ...at, collection: "drafts", patch: { body: "New words", status: "approved" } }).patch, { body: "New words", status: "approved" });
  assert.deepEqual(withApproval({ ...at, collection: "drafts", patch: { note: "Later" } }).patch, { note: "Later" });
});

test("an import names the record that is wrong and refuses the whole file", () => {
  const task = { title: "T", biz: "app", owner: "you", status: "todo", extra: "kept" };
  const good = parseImport({ records: [{ collection: "tasks", id: "a", data: task }] });
  assert.ok(good.ok && (good.records[0].data as typeof task).extra === "kept");
  const errors = [
    [{ records: [] }, /isn't a plans file/],
    [{ records: [{ collection: "constructor", id: "a", data: {} }] }, /Unknown kind.*constructor\/a/],
    [{ records: [{ collection: "tasks", id: "a", data: { ...task, status: "?" } }] }, /tasks\/a: status/],
    [{ records: [{ collection: "tasks", id: "a", data: task }, { collection: "tasks", id: "a", data: task }] }, /Listed twice/],
  ] as const;
  for (const [input, message] of errors) {
    const r = parseImport(input);
    assert.ok(!r.ok);
    assert.match(r.error, message);
  }
});

test("items: open before done, fix-first, then by date with undated last", () => {
  const meta = { version: 1, updatedAt: "", updatedBy: "" };
  const t = (id: string, over: object) => ({ id, title: id, biz: "a", owner: "you" as const, status: "todo" as const, ...meta, ...over });
  const items = toItems({
    tasks: [t("undated", {}), t("done", { status: "done", due: "2027-01-01" }), t("late", { due: "2027-02-01", phase: "market" }), t("soon", { due: "2027-01-02", phase: "added" })],
    issues: [{ id: "first", title: "first", app: "a", who: "claude", status: "todo", pri: 0, ...meta }],
  });
  assert.deepEqual(items.map((i) => i.id), ["first", "soon", "late", "undated", "done"]);
  assert.deepEqual(items.map((i) => i.group), ["live", "later", "market", "live", "live"]);
});
