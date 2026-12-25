import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPlans, openValue, readConnections, saveConnection } from "../../src/lib/connections/entries";
import { saveInput, tailOf, type SaveInput } from "../../src/lib/connections/schema";
import { seal, unseal } from "../../src/lib/connections/vault";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

process.env.CONNECTIONS_KEY_SECRET = "c".repeat(48);
process.env.PROGRESS_WRITE_KEY = "write-key";

const SHEET = "11111111-1111-4111-8111-111111111111";
const ID = "22222222-2222-4222-8222-222222222222";
const SECRET = "33333333-3333-4333-8333-333333333333";
const CSV = 'Key,Value\nLogin,me@example.invalid\nPassword: hunter two,\nToken,"first\nsecond"\nEmpty,\nBoth,someone/#987\n"apiKey: ""quoted"",",';

async function withDatabase<T>(script: Parameters<typeof scriptedFetch>[0], run: () => Promise<T>) {
  const { f, calls } = scriptedFetch(script);
  const real = globalThis.fetch;
  globalThis.fetch = f;
  try {
    const { result, error, logs } = await captureLogs(run);
    if (error) throw error;
    return { result: result as T, logs, sent: calls.map((c) => ({ fn: c.url.split("/rpc/")[1], raw: c.body!, body: JSON.parse(c.body!) })) };
  } finally {
    globalThis.fetch = real;
  }
}
const DETAILS = { name: "", env: "", link: "", login: "", notes: "", plain: [] };
const input = (over: Partial<SaveInput> = {}): SaveInput => ({ id: null, version: 0, app: "App", platform: "Host", name: "", env: "", link: "", login: "me@example.invalid", notes: "", plain: [], secrets: [{ id: null, label: "Password", value: "hunter two" }], ...over });

test("saving sends the database no readable login, note or password", async () => {
  const { result, sent, logs } = await withDatabase([json(200, 1)], () => saveConnection(input({ notes: "a private note" }), "admin@example.invalid"));
  assert.equal(result.ok, true);
  for (const s of ["me@example.invalid", "a private note", "hunter two"]) assert.ok(!sent[0].raw.includes(s) && !logs.includes(s), s);
  const { p_id, p_sealed, p_secrets } = sent[0].body;
  assert.equal(JSON.parse(unseal(`connection:${p_id}`, p_sealed)!.toString()).login, "me@example.invalid");
  assert.equal(unseal(`value:${p_secrets[0].id}`, p_secrets[0].sealed)!.toString(), "hunter two");
});

test("a value's ending is kept for recognising it; a short one gives away less", async () => {
  assert.deepEqual(["hunter two", "tiger", "4411"].map(tailOf), ["two", "r", ""]);
  const { sent } = await withDatabase([json(200, 1)], () => saveConnection(input(), "a"));
  const { p_id, p_sealed, p_secrets } = sent[0].body;
  assert.deepEqual(JSON.parse(unseal(`connection:${p_id}`, p_sealed)!.toString()).tails, { [p_secrets[0].id]: "two" });
});

test("an unchanged password is kept, a new one needs a value, and an old version is refused", async () => {
  const old = { id: ID, app: "App", platform: "Host", sealed: seal(`connection:${ID}`, Buffer.from(JSON.stringify({ ...DETAILS, tails: { [SECRET]: "two" } }))), secrets: [], source: null, version: 3, updated_at: "", updated_by: "a" };
  const kept = await withDatabase([json(200, [old]), json(200, null)], () => saveConnection(input({ id: ID, version: 3, secrets: [{ id: SECRET, label: "Password", value: null }] }), "a"));
  assert.deepEqual(JSON.parse(unseal(`connection:${ID}`, kept.sent[1].body.p_sealed)!.toString()).tails, { [SECRET]: "two" }, "its ending stays too");
  assert.deepEqual(kept.sent[1].body.p_secrets, [{ id: SECRET, label: "Password", sealed: null }]);
  assert.equal("status" in kept.result && kept.result.status, 409);
  const empty = await withDatabase([], () => saveConnection(input({ secrets: [{ id: null, label: "Password", value: null }] }), "a"));
  assert.equal("status" in empty.result && empty.result.status, 400);
});

test("a value opens with the asker's name recorded, and a swapped one doesn't open", async () => {
  const good = await withDatabase([json(200, seal(`value:${SECRET}`, Buffer.from("hunter two")))], () => openValue(ID, SECRET, "copy", "admin@example.invalid"));
  assert.deepEqual(good.result, { ok: true, value: "hunter two" });
  assert.deepEqual([good.sent[0].fn, good.sent[0].body.p_actor, good.sent[0].body.p_how], ["connection_value_open", "admin@example.invalid", "copy"]);
  assert.ok(!good.logs.includes("hunter"));
  const swapped = await withDatabase([json(200, seal("value:other", Buffer.from("x")))], () => openValue(ID, SECRET, "view", "a"));
  assert.equal(swapped.result.ok, false);
});

test("the page's data has the names and last characters of passwords, never the values", async () => {
  const d = { name: "", env: "", link: "https://host.example", login: "me", notes: "", plain: [], tails: { [SECRET]: "two" } };
  const row = { id: ID, app: "App", platform: "Host", sealed: seal(`connection:${ID}`, Buffer.from(JSON.stringify(d))), secrets: [{ id: SECRET, label: "Password" }], source: null, version: 1, updated_at: "2026-12-24", updated_by: "a" };
  const { result } = await withDatabase([json(200, [row, { ...row, id: SECRET }]), json(200, [])], readConnections);
  assert.equal(result.connections.length, 1);
  assert.deepEqual(result.connections[0].secrets, [{ id: SECRET, label: "Password", tail: "two" }]);
  assert.equal(result.unreadable, 1, "one that can't be opened is counted, not hidden");
});

test("only web links are accepted", () => {
  assert.equal(saveInput.safeParse(input({ link: "javascript:alert(1)" })).success, false);
  assert.equal(saveInput.safeParse(input({ link: "https://host.example/a" })).success, true);
});

test("a sheet's plan becomes connections; edited ones are left alone and empty cells left out", async () => {
  const plan = {
    complete: true,
    items: [
      { key: "one", app: "App", platform: "Host", login: { at: "0:1:1" }, secrets: [{ label: "Password", value: { at: "0:2:0", after: true } }, { label: "Token", value: { at: "0:3:1", line: 1 } }, { label: "None", value: { at: "0:4:1" } }, { label: "Half", value: { at: "0:5:1", half: "after" } }, { label: "Quoted", value: { at: "0:6:0", after: true } }], plain: [{ label: "User", value: { at: "0:5:1", half: "before" } }] },
      { key: "two", app: "App", platform: "Mail" },
    ],
  };
  const edited = { id: ID, app: "App", platform: "Mail", sealed: "", secrets: [], source: "two", version: 2, updated_at: "", updated_by: "admin@example.invalid" };
  const { result, sent } = await withDatabase(
    [json(200, [{ id: SHEET, name: "x.csv", plan }]), json(200, seal(`sheet:${SHEET}`, Buffer.from(CSV))), json(200, [edited, { ...edited, id: SECRET, source: "gone", updated_by: "Imported from the sheet" }, { ...edited, id: SHEET, source: "gone-edited" }]), json(200, 1), json(200, true), json(200, null)],
    applyPlans,
  );
  assert.deepEqual(result, { saved: 1, kept: 1, removed: 1, failed: 0 });
  const saved = sent[3].body;
  assert.equal(JSON.parse(unseal(`connection:${saved.p_id}`, saved.p_sealed)!.toString()).login, "me@example.invalid");
  assert.deepEqual(saved.p_secrets.map((s: { id: string; label: string; sealed: string }) => [s.label, unseal(`value:${s.id}`, s.sealed)!.toString()]), [["Password", "hunter two"], ["Token", "second"], ["Half", "#987"], ["Quoted", "quoted"]]);
  assert.deepEqual(JSON.parse(unseal(`connection:${saved.p_id}`, saved.p_sealed)!.toString()).plain, [{ label: "User", value: "someone" }]);
  assert.equal(saved.p_source, "one", "the same entry whichever sheet it comes from");
  assert.deepEqual([sent[4].fn, sent[4].body.p_id], ["connection_remove", SECRET], "one the new sheet no longer has");
  assert.equal(sent[5].fn, "connection_sheet_plan_done");
});
