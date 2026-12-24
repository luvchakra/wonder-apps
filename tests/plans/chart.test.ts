import assert from "node:assert/strict";
import { test } from "node:test";
import { applyEdit, chartProblem, clash, forChart, loops, milestonesOf, stagesOf, standing, toBars, withDates, withWaits, type Bar, type ChartPlans } from "../../src/lib/plans/chart";
import { edit, newTask, type Edit } from "../../src/lib/plans/schema";
import { saveEdit } from "../../src/lib/plans/store";
import { describeChange } from "../../src/lib/plans/tickets";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

const meta = { version: 1, updatedAt: "", updatedBy: "" };
const plans = (): ChartPlans => ({
  businesses: [{ id: "app", name: "App", order: 1, golive: { safe: "2027-01-20", charge: "2027-04-01", gate: "Made up" }, bars: [["2027-01-01", "2027-03-01", "Pilot"], ["bad", "2027-03-01", "Skipped"], ["2027-04-01", "2027-05-01", "Paid", true]], ...meta }],
  tasks: [
    { id: "a", title: "A", biz: "app", owner: "you", status: "todo", start: "2027-01-05", due: "2027-01-10", ...meta },
    { id: "b", title: "B", biz: "app", owner: "claude", status: "todo", due: "2027-01-08", after: ["tasks/a"], ...meta },
    { id: "gone", title: "Gone", biz: "app", owner: "you", status: "todo", due: "2027-01-08", removed: true, ...meta },
  ],
  issues: [{ id: "app-01", title: "One", app: "app", who: "claude", status: "todo", ...meta }, { id: "app-02", title: "Two", app: "app", who: "claude", status: "todo", blockedBy: ["app-01"], fix: "PRIVATE", ...meta }],
  decisions: [{ id: "d", q: "Which?", options: ["x"], answer: "", note: "", ...meta }],
});
const get = (p: ChartPlans, ref: string) => toBars(p).find((b) => b.ref === ref)!;
const biz = (p: ChartPlans) => p.businesses[0];
/** Checks the change is one the server accepts, then applies it. */
function change(p: ChartPlans, b: Bar, patch: object): ChartPlans {
  const e = { collection: b.collection, id: b.id, version: 1, patch };
  assert.ok(edit.safeParse(e).success, JSON.stringify(edit.safeParse(e).error?.issues));
  assert.equal(chartProblem(p, e as Edit), null);
  return applyEdit(p, e);
}

test("the chart is drawn from the records: dates, older stages, tasks, tickets and decisions, without deleted tasks", () => {
  const p = plans();
  assert.deepEqual(toBars(p).map((b) => b.ref), ["businesses/app/safe", "businesses/app/charge", "businesses/app/s1", "businesses/app/s3", "tasks/a", "tasks/b", "issues/app-01", "issues/app-02", "decisions/d"]);
  assert.deepEqual(get(p, "issues/app-02").waits, ["issues/app-01"]);
  assert.ok(!JSON.stringify(forChart(p)).includes("PRIVATE"));
  assert.deepEqual(toBars(forChart(p)), toBars(p));
});

test("every kind of item can be moved and renamed through an allowed change", () => {
  let p = plans();
  p = change(p, get(p, "businesses/app/safe"), withDates(get(p, "businesses/app/safe"), { start: "", end: "2027-01-22" }, "", biz(p)));
  assert.deepEqual(biz(p).golive, { safe: "2027-01-22", charge: "2027-04-01", gate: "Made up" });
  p = change(p, get(p, "businesses/app/s1"), withDates(get(p, "businesses/app/s1"), { start: "2027-01-02", end: "2027-03-02" }, "Trial", biz(p)));
  assert.deepEqual(stagesOf(biz(p)).map((s) => [s.id, s.title, s.start]), [["s1", "Trial", "2027-01-02"], ["s3", "Paid", "2027-04-01"]]);
  for (const ref of ["tasks/a", "issues/app-01", "decisions/d"]) {
    p = change(p, get(p, ref), withDates(get(p, ref), { start: "2027-02-01", end: "2027-02-03" }, "New"));
    const b = get(p, ref);
    assert.deepEqual([b.title, b.start, b.end], ["New", "2027-02-01", "2027-02-03"]);
  }
});

test("links: a ticket waiting for a ticket uses its own “blocked by”; loops and unknown items are refused", () => {
  let p = plans();
  const two = get(p, "issues/app-02");
  assert.deepEqual(withWaits(two, ["issues/app-01", "tasks/a"]), { after: ["tasks/a"] });
  assert.deepEqual(withWaits(two, []), { blockedBy: [] });
  p = change(p, two, withWaits(two, ["issues/app-01", "tasks/b"]));
  const safe = get(p, "businesses/app/safe");
  p = change(p, safe, withWaits(safe, ["issues/app-02"], biz(p)));
  assert.deepEqual(get(p, "businesses/app/safe").waits, ["issues/app-02"]);
  assert.ok(loops(toBars(p), "tasks/a", "businesses/app/safe"));
  const at = { collection: "tasks" as const, id: "a", version: 1 };
  assert.match(chartProblem(p, { ...at, patch: { after: ["businesses/app/safe"] } })!, /loop/);
  assert.match(chartProblem(p, { ...at, patch: { after: ["tasks/none"] } })!, /isn't there/);
  assert.match(chartProblem(p, { ...at, patch: { start: "2027-02-01" } })!, /before it starts/);
  assert.equal(edit.safeParse({ ...at, patch: { after: ["../x"] } }).success, false);
});

test("a clash is an item starting before what it waits for has finished", () => {
  const p = plans();
  const a = get(p, "tasks/a");
  assert.ok(clash(get(p, "tasks/b"), a));
  assert.ok(!clash({ ...get(p, "tasks/b"), end: "2027-01-10" }, a));
  assert.ok(clash({ ...get(p, "tasks/b"), start: "2027-01-10", end: "2027-01-12" }, a));
  assert.ok(!clash(get(p, "tasks/b"), { ...a, status: "done" }));
});

test("a ticket's history records a new start and link; a new task can carry a start", () => {
  const t = plans().issues[0];
  assert.equal(describeChange(t, { start: "2027-01-02", after: ["tasks/a"] }), "Start: No date → 2027-01-02\nWaits for, on the go-live chart: none → tasks/a");
  assert.ok(newTask.safeParse({ title: "T", biz: "app", owner: "you", start: "2027-01-01", due: "2027-01-02", focus: "live" }).success);
});

test("the server refuses a loop between tasks and saves nothing", async () => {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const rows = plans().tasks.map(({ id, ...data }) => ({ collection: "tasks", id, data, version: 1, updated_at: "", updated_by: "" }));
  const s = scriptedFetch([json(200, rows)]);
  const orig = globalThis.fetch;
  globalThis.fetch = s.f;
  try {
    const { result } = await captureLogs(() => saveEdit({ collection: "tasks", id: "a", version: 1, patch: { after: ["tasks/b"] } }, "a@example.invalid"));
    assert.ok(result && !result.ok && result.status === 400);
    assert.equal(s.calls.length, 1);
  } finally {
    globalThis.fetch = orig;
  }
});

test("items go under the key date that waits for them, else the next one after they end", () => {
  const p = plans();
  const t = (id: string, due: string, over = {}) => ({ id, title: id, biz: "app", owner: "you" as const, status: "todo" as const, due, ...meta, ...over });
  p.tasks = [t("early", "2027-01-05", { status: "done" }), t("mid", "2027-02-05"), t("late", "2027-06-01"), t("linked", "2027-01-06"), t("behind", "2027-01-04")];
  p.tasks[3] = { ...p.tasks[3], after: ["tasks/behind"] };
  p.businesses[0] = { ...p.businesses[0], holds: { safe: [], charge: ["tasks/linked"] } };
  const m = milestonesOf(toBars(p).filter((b) => b.app === "app"));
  assert.deepEqual(m.map((x) => [x.title, x.items.map((b) => b.id)]), [["Pilot", []], ["Safe for real people", ["early"]], ["Can charge", ["behind", "linked", "mid"]], ["Paid", []], ["After these dates", ["late"]]]);
  assert.deepEqual(standing(m.flatMap((x) => x.items), "2027-01-05"), { total: 5, done: 1, late: 1 });
  p.tasks = [t("a", "2027-01-05", { biz: "hub", phase: "clear" }), t("b", "2027-01-06", { biz: "hub", phase: "added" })];
  assert.deepEqual(milestonesOf(toBars(p).filter((b) => b.app === "hub")).map((x) => x.title), ["Get ready", "Other shared work"]);
});
