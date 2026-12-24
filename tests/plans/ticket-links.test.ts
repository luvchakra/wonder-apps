import assert from "node:assert/strict";
import { test } from "node:test";
import { edit, newComment } from "../../src/lib/plans/schema";
import { addComment, isImage, readFile, saveEdit } from "../../src/lib/plans/store";
import { blockedByThis, chains, clearFirst, heldUpBy, linkProblem, openBlockersOf, relatedTo } from "../../src/lib/plans/ticket-links";
import type { Ticket } from "../../src/lib/plans/tickets";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

const ME = "a@example.invalid";
const t = (id: string, blockedBy: string[] = [], over: Partial<Ticket> = {}): Ticket => ({ id, version: 1, updatedAt: "2026-12-24T00:00:00Z", updatedBy: ME, title: id, app: "app", who: "claude", status: "todo", blockedBy, ...over });
const ids = (l: Ticket[]) => l.map((x) => x.id);

async function withFetch<T>(script: Parameters<typeof scriptedFetch>[0], fn: () => Promise<T>) {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const s = scriptedFetch(script);
  const orig = globalThis.fetch;
  globalThis.fetch = s.f;
  try {
    return { result: (await captureLogs(fn)).result!, calls: s.calls.map((c) => ({ fn: c.url.split("/").pop(), body: JSON.parse(c.body!) })) };
  } finally {
    globalThis.fetch = orig;
  }
}
const row = (id: string, over: object = {}) => ({ collection: "issues", id, data: { title: id, app: "app", who: "claude", status: "todo", ...over }, version: 1, updated_at: "2026-12-24T00:00:00Z", updated_by: ME });

test("a done blocker no longer blocks, and a done ticket is not blocked", () => {
  const all = [t("a"), t("b", [], { status: "done" }), t("c", ["a", "b"]), t("d", ["a"], { status: "done" })];
  assert.deepEqual(ids(openBlockersOf(all[2], all)), ["a"]);
  assert.deepEqual(openBlockersOf(all[3], all), []);
  assert.deepEqual(ids(blockedByThis(all[0], all)), ["c", "d"]);
  assert.deepEqual(ids(heldUpBy(all[0], all)), ["c"]);
});

test("a related ticket shows on both sides", () => {
  const all = [t("a", [], { related: ["b"] }), t("b")];
  assert.deepEqual([ids(relatedTo(all[0], all)), ids(relatedTo(all[1], all))], [["b"], ["a"]]);
});

test("loops, unknown tickets and links to itself are refused", () => {
  const all = [t("a", ["b"]), t("b", ["c"]), t("c")];
  assert.match(linkProblem("c", { blockedBy: ["a"] }, all)!, /loop/);
  assert.match(linkProblem("c", { blockedBy: ["x"] }, all)!, /no ticket X/);
  assert.match(linkProblem("c", { related: ["c"] }, all)!, /itself/);
  assert.equal(linkProblem("a", { blockedBy: ["b", "c"], related: ["c"] }, all), null);
});

test("chains are split and put in order of waiting; what to clear first is what nothing blocks", () => {
  const all = [t("a"), t("b", ["a"]), t("c", ["a", "b"]), t("x", [], { pri: 0 }), t("y", ["x"]), t("alone")];
  assert.deepEqual(chains(all).map((c) => c.columns.map(ids)), [[["x"], ["y"]], [["a"], ["b"], ["c"]]]);
  assert.deepEqual(clearFirst(all).map((f) => [f.t.id, ids(f.holds)]), [["a", ["b", "c"]], ["x", ["y"]]]);
  // A second blocker is drawn next to the ticket that waits for it.
  const two = [t("a"), t("b", ["a"]), t("c", ["b", "d"]), t("d")];
  assert.deepEqual(chains(two)[0].columns.map(ids), [["a"], ["b", "d"], ["c"]]);
  // A loop written straight into the database is still drawn.
  assert.equal(chains([t("a", ["b"]), t("b", ["a"])]).length, 1);
});

test("a link is saved with its history entry; a loop writes nothing", async () => {
  const change = edit.parse({ collection: "issues", id: "app-02", version: 1, patch: { blockedBy: ["app-01"] } });
  const ok = await withFetch([json(200, [row("app-01"), row("app-02")]), json(200, 2)], () => saveEdit(change, ME));
  assert.deepEqual(ok.result, { ok: true, version: 2 });
  assert.equal(ok.calls[1].body.p_patch.activity[0].text, "Blocked by: none → APP-01");
  const loop = await withFetch([json(200, [row("app-01", { blockedBy: ["app-02"] }), row("app-02")])], () => saveEdit(change, ME));
  assert.ok(!loop.result.ok && loop.result.status === 400);
  assert.equal(loop.calls.length, 1);
});

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64");

test("a screenshot is stored once, before the comment that shows it", async () => {
  const comment = newComment.parse({ id: "app-01", text: "", image: { name: "shot.png", type: "image/png", data: png } });
  const { result, calls } = await withFetch([json(200, [row("app-01")]), json(200, null), json(200, null), json(200, [row("app-01")]), json(200, 3)], () => addComment(comment, ME));
  assert.deepEqual(result, { ok: true, version: 3 });
  assert.deepEqual(calls.map((c) => c.fn), ["plan_records_all", "ticket_file_add", "plan_record_save", "plan_records_all", "plan_record_save"]);
  assert.deepEqual(calls[4].body.p_patch.activity[0].file, { id: calls[1].body.p_id, name: "shot.png" });
});

test("only real pictures are accepted, and an empty comment is not", async () => {
  assert.ok(isImage({ type: "image/png", data: png }));
  assert.ok(!isImage({ type: "image/jpeg", data: png }));
  const fake = { id: "app-01", text: "x", image: { name: "a.png", type: "image/png" as const, data: Buffer.from("<svg onload=1>").toString("base64") } };
  const { result, calls } = await withFetch([], () => addComment(fake, ME));
  assert.ok(!result.ok && result.status === 400);
  assert.equal(calls.length, 0);
  assert.ok(!newComment.safeParse({ id: "app-01", text: " " }).success);
  assert.ok(!newComment.safeParse({ ...fake, image: { ...fake.image, type: "image/svg+xml" } }).success);
  assert.equal(await readFile("../x"), null);
});
