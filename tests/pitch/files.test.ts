import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { fill, valuesOf } from "../../src/lib/pitch/fill";
import { makeFile } from "../../src/lib/pitch/files";
import { runModel, summary } from "../../src/lib/pitch/model";
import { sheets } from "../../src/lib/pitch/xlsx";
import { nobody, samplePack } from "./sample";

test("the investor pack holds the deck, the documents and the model, and leaves the private notes out", async () => {
  const p = samplePack({ name: "Sample/App" });
  const file = await makeFile(p, nobody, "all.zip");
  const zip = await JSZip.loadAsync(file!.bytes);
  assert.equal(file!.name, "Sample-App-Investor-Pack.zip");
  assert.deepEqual(Object.keys(zip.files).sort(), ["Sample-App-Financial-Model.xlsx", "Sample-App-Investor-Deck.pptx", "Sample-App-Investor-Memo.docx", "Sample-App-One-Pager.docx"]);
  const memo = await JSZip.loadAsync(await zip.file("Sample-App-Investor-Memo.docx")!.async("nodebuffer"));
  const text = await memo.file("word/document.xml")!.async("string");
  assert.match(text, /<w:tbl>/);
  assert.ok(text.includes(fill("{{need}}", valuesOf(p, nobody))));
});

test("only the known files can be downloaded", async () => {
  for (const key of ["", "deck", "../deck.pptx", "constructor.docx", "qa", "x.zip"]) assert.equal(await makeFile(samplePack(), nobody, key), null, key);
});

test("the model: cash is the running total, and it can fail to pay for itself", () => {
  const p = samplePack();
  const m = runModel(p.model);
  assert.equal(m.length, 36);
  assert.ok(Math.abs(m[35].cash - m.reduce((a, x) => a + x.net, 0)) < 1e-6);
  assert.equal(summary(p.model).need, Math.max(0, -Math.min(...m.map((x) => x.cash))));
  assert.equal(summary({ ...p.model, price: 0 }).breakEven, null);
});

test("the workbook's monthly sheet is formulas that carry the model's numbers", () => {
  const p = samplePack();
  const monthly = sheets(p).find((s) => s.name === "Monthly")!;
  const first = monthly.rows.findIndex((r) => r[0]?.v === 1);
  runModel(p.model).forEach((m, i) => {
    const row = monthly.rows[first + i];
    assert.deepEqual([row[5]?.v, row[12]?.v, row[13]?.v], [m.customers, m.net, m.cash]);
    for (const c of [3, 4, 5, 6, 7, 12, 13]) assert.ok(row[c]?.f, `month ${i + 1}, column ${c}`);
  });
});
