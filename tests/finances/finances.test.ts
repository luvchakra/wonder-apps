import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { blank, entryData, type Entry, type EntryData } from "../../src/lib/finances/schema";
import { apply, isBill, readFinances } from "../../src/lib/finances/store";
import { addMonths, changes, expected, gstMonths, missing, nextOf, parseAmount, summarize, totalText, yearOf } from "../../src/lib/finances/sums";
import { sheets, workbook } from "../../src/lib/finances/workbook";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";

const ID = "11111111-1111-4111-8111-111111111111";
const data = (over: Partial<EntryData> = {}): EntryData => ({ ...blank("ark", "out", "paid", "2026-12-10"), title: "Domain", party: "Example Names", amount: 118_00, ...over });
const taxed = { gst: "charged", taxable: 100_00, igst: 18_00 } as const;
const entry = (no: number, over: Partial<EntryData> = {}): Entry => ({ ...data(over), id: ID.replace(/1$/, String(no)), no, version: 1, createdAt: "", updatedAt: "", updatedBy: "a@example.invalid" });
const row = (e: Entry) => ({ id: e.id, no: e.no, version: e.version, created_at: "", updated_at: "", updated_by: "a@example.invalid", data: Object.fromEntries(Object.keys(data()).map((k) => [k, e[k as keyof EntryData]])) });

test("a bill is accepted only when its parts add up", () => {
  const why = (over: Partial<EntryData>) => entryData.safeParse(data(over)).error?.issues[0]?.message ?? "";
  assert.equal(why({}), "");
  assert.equal(why(taxed), "");
  assert.equal(why({ gst: "charged", taxable: 100_00, cgst: 9_00, sgst: 9_00 }), "");
  assert.equal(why({ gst: "reverse", taxable: 118_00, igst: 21_24 }), "");
  assert.match(why({ ...taxed, igst: 10_00 }), /don't add up/);
  assert.match(why({ gst: "charged", taxable: 100_00, cgst: 9_00, sgst: 8_00 }), /same amount/);
  assert.match(why({ gst: "charged", taxable: 91_00, cgst: 9_00, sgst: 9_00, igst: 9_00 }), /either IGST/);
  assert.match(why({ igst: 1 }), /how GST applies/);
  assert.match(why({ amount: 0 }), /more than zero/);
  assert.match(why({ date: "2026-02-30" }), /Choose a date/);
  assert.match(why({ state: "cancelled" }), /why it is cancelled/);
  assert.match(why({ gstin: "29ABC" }), /GSTIN/);
  assert.equal(why({ gstin: "29ABCDE1234F1Z5" }), "");
  assert.equal(why({ gstin: "9917USA29003OSB" }), "");
});

test("amounts are read exactly", () => {
  assert.deepEqual(["1,234.50", "₹ 29.59", "0.1", "1.005", "-4", "abc", ""].map(parseAmount), [123450, 2959, 10, null, null, null, null]);
});

test("the financial year runs from April to March", () => {
  assert.deepEqual(["2027-01-02", "2027-03-31", "2027-04-01"].map(yearOf), [2026, 2026, 2027]);
});

test("a repeating cost keeps its day of the month and carries nothing of the last bill", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  const feb = nextOf(data({ date: "2027-01-31", repeat: "monthly", billNo: "A1", billDate: "2027-01-30", ref: "x" }))!;
  assert.deepEqual([feb.date, feb.state, feb.billNo, feb.billDate, feb.ref], ["2027-02-28", "planned", "", "", ""]);
  assert.equal(nextOf(feb)!.date, "2027-03-31");
  assert.equal(nextOf(data()), null);
  assert.ok(entryData.safeParse(feb).success);
});

test("sums: dollars without a rupee amount stay dollars, and money the founder puts in isn't earned", () => {
  const list = [
    data(), data({ currency: "USD", amount: 29_59 }), data({ currency: "USD", amount: 10_00, inr: 900_00 }), data({ state: "cancelled", reason: "twice" }), data({ date: "2026-03-31" }),
    data({ dir: "in", category: "sales", amount: 500_00 }), data({ dir: "in", category: "capital", amount: 9_000_00 }),
    data({ state: "planned", date: "2027-01-15", repeat: "monthly", amount: 100_00 }), data({ state: "planned", date: "2027-06-01", repeat: "yearly", amount: 1200_00 }), data({ state: "planned", date: "2026-12-20", amount: 7_00 }),
  ];
  const s = summarize(list, 2026, "2027-01-02");
  assert.equal(totalText(s.spent), "₹1,018 + US$29.59");
  assert.equal(s.received.inr, 500_00);
  assert.equal(s.soon.inr, 107_00);
  assert.equal(s.monthly.inr, 200_00);
  assert.equal(s.year.inr, 12 * 100_00 + 1200_00 + 7_00);
  assert.equal(expected(list, "2027-03-01").length, 3);
});

test("GST by month: by the bill's date, at the bank's rate, and what isn't known is counted apart", () => {
  const [nov, dec, ...rest] = gstMonths([
    entry(1, { ...taxed, billDate: "2026-11-30", credit: "yes" }),
    entry(2, { currency: "USD", amount: 10_00, inr: 900_00, gst: "reverse", taxable: 10_00, igst: 1_80 }),
    entry(3, { currency: "USD", amount: 10_00, gst: "reverse", taxable: 10_00, igst: 1_80 }),
    entry(4), entry(5, { dir: "in", category: "sales", ...taxed }), entry(6, { dir: "in", category: "refund", ...taxed }), entry(7, { dir: "in", category: "capital" }),
    entry(8, { state: "planned", date: "2027-02-01" }),
  ], 2026);
  assert.deepEqual([nov.month, nov.bought.igst, nov.bought.claim], ["2026-11", 18_00, 18_00]);
  assert.deepEqual([dec.reverse.taxable, dec.reverse.igst, dec.sold.igst, dec.bought.igst, dec.open], [900_00, 162_00, 18_00, -18_00, 2]);
  assert.equal(rest.length, 0);
});

test("what an audit would miss is listed, and changes are told in words", () => {
  assert.deepEqual(missing(entry(1), []), ["the bill", "bill number", "GST", "which account"]);
  const full = entry(1, { ...taxed, billNo: "B1", gstin: "29ABCDE1234F1Z5", paidBy: "personal" });
  assert.deepEqual(missing(full, [{ id: "f", entry: full.id, name: "b.pdf", type: "application/pdf", added_at: "", added_by: "" }]), []);
  assert.deepEqual(missing(entry(1, { state: "planned" }), []), []);
  assert.equal(changes(undefined, data()), "Added");
  assert.equal(changes(data(), data({ amount: 120_00, note: "x" })), "amount: 118.00 → 120.00; note: empty → x");
});

test("the accountant's file holds every transaction as text, dates and numbers, never as a formula", () => {
  const e = entry(1, { ...taxed, title: '=HYPERLINK("x") <b>', billNo: "B1" });
  const history = { changes: [{ entry: e.id, no: 1, version: 1, data: data(), actor: "a@example.invalid", at: "2026-12-10T00:00:00Z" }], locks: [] };
  const list = sheets([e, entry(2, { date: "2025-01-01" }), entry(3, { state: "planned", date: "2027-01-09" })], [], history, 2026, "2027-01-02");
  const of = (name: string) => list.find((s) => s.name === name)!.rows;
  assert.deepEqual([of("Transactions").length, of("GST by month").length, of("Upcoming").length, of("Missing").length, of("Changes").length], [2, 2, 2, 2, 2]);
  for (const s of list.filter((x) => x.name !== "Read me")) for (const r of s.rows) assert.equal(r.length, s.rows[0].length, s.name);
  const files = unzipSync(workbook(list));
  const sheet = strFromU8(files["xl/worksheets/sheet2.xml"]);
  assert.match(sheet, /t="inlineStr"><is><t xml:space="preserve">=HYPERLINK\(&quot;x&quot;\) &lt;b&gt;/);
  assert.doesNotMatch(sheet, /<f>/);
  assert.match(sheet, /<v>118\.00<\/v>/);
});

async function withFetch<T>(script: Parameters<typeof scriptedFetch>[0], fn: () => Promise<T>) {
  process.env.PROGRESS_WRITE_KEY = "write-key";
  const s = scriptedFetch(script);
  const orig = globalThis.fetch;
  globalThis.fetch = s.f;
  try {
    return { ...(await captureLogs(fn)), calls: s.calls };
  } finally {
    globalThis.fetch = orig;
  }
}
const stored = (...list: Entry[]) => json(200, { entries: list.map(row), files: [], locked_to: null });
const save = (d: EntryData, version = 0, id = ID) => () => apply({ action: "save", id, version, data: d }, "a@example.invalid");

test("reading: an entry with the wrong shape is named by its number and never logged", async () => {
  const { result, logs } = await withFetch([json(200, { entries: [row(entry(1)), { ...row(entry(2)), data: { title: "SECRET-TEXT" } }], files: [], locked_to: null })], readFinances);
  assert.deepEqual([result!.entries.length, result!.unreadable], [1, [2]]);
  assert.ok(!logs.includes("SECRET-TEXT"));
  assert.equal((await withFetch([json(404, { code: "PGRST202" })], readFinances)).result!.state, "not_set_up");
  assert.equal((await withFetch([json(500, {})], readFinances)).result!.state, "error");
});

test("paying a repeating cost plans the next one in the same step, and only once", async () => {
  const old = entry(4, { state: "planned", repeat: "monthly" });
  const first = await withFetch([stored(old), json(200, { no: 4, version: 2 })], save(data({ repeat: "monthly" }), 1, old.id));
  assert.deepEqual(first.result, { ok: true, no: 4, version: 2, next: "2027-01-10" });
  assert.equal(JSON.parse(first.calls[1].body!).p_next.date, "2027-01-10");
  const again = await withFetch([stored(entry(4, { repeat: "monthly" })), json(200, { no: 4, version: 3 })], save(data({ repeat: "monthly", note: "x" }), 2, old.id));
  assert.equal(JSON.parse(again.calls[1].body!).p_next, null);
});

test("a bill can't be entered twice, and what is done stays in the books", async () => {
  const bill = { billNo: "INV-7" };
  const twice = (await withFetch([stored(entry(1, bill))], save(data({ billNo: "inv-7 ", party: "example names" }), 0, entry(2).id))).result!;
  assert.ok(!twice.ok && /F-0001/.test(twice.error));
  const back = (await withFetch([stored(entry(1))], save(data({ state: "planned" }), 1, entry(1).id))).result!;
  assert.ok(!back.ok && back.status === 400);
  const dead = (await withFetch([stored(entry(1, { state: "cancelled", reason: "x" }))], save(data(), 1, entry(1).id))).result!;
  assert.ok(!dead.ok && dead.status === 400);
});

test("a stale version, a closed period and a failure are told apart, and nothing is logged", async () => {
  const at = async (r: Response) => withFetch([stored(), r], save(data({ title: "SECRET-TEXT" })));
  const stale = (await at(json(200, null))).result!;
  assert.ok(!stale.ok && stale.status === 409);
  const closed = (await at(json(400, { message: "period closed" }))).result!;
  assert.ok(!closed.ok && /closed/.test(closed.error));
  const failed = await at(json(500, { message: "SECRET-TEXT" }));
  assert.ok(!failed.result!.ok && !failed.logs.includes("SECRET-TEXT"));
});

test("only a PDF or a picture is kept as a bill", () => {
  const b64 = (s: string) => Buffer.from(s, "latin1").toString("base64");
  assert.ok(isBill({ type: "application/pdf", data: b64("%PDF-1.7 rest") }));
  assert.ok(!isBill({ type: "application/pdf", data: b64("<html><script>") }));
  assert.ok(isBill({ type: "image/jpeg", data: b64("\xff\xd8\xff\xe0aaaa") }));
});
