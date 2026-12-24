import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { drawDeck, stampOf } from "../../src/lib/pitch/deck";
import { fill, gaps, runs, valuesOf } from "../../src/lib/pitch/fill";
import { H, W } from "../../src/lib/pitch/layout";
import { plural, rupees } from "../../src/lib/pitch/model";
import { buildPptx, type Pictures } from "../../src/lib/pitch/pptx";
import { nobody, samplePack } from "./sample";

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const pics: Pictures = new Map(["sample-logo", "sample-logo-dark", "sample-cover"].map((k) => [k, { type: "image/png", w: 1, h: 1, bytes: PIXEL }]));

test("every element of every kind of slide stays on the slide", () => {
  for (const [i, s] of drawDeck(samplePack(), nobody).entries()) {
    assert.ok(s.title);
    for (const e of s.els) {
      const h = e.k === "table" ? e.rowH.reduce((a, b) => a + b, 0) : e.h;
      assert.ok(e.x >= 0 && e.y >= 0 && e.w > 0 && h > 0 && e.x + e.w <= W + 0.01 && e.y + h <= H + 0.01, `slide ${i + 1}: ${JSON.stringify(e).slice(0, 200)}`);
    }
  }
});

test("a missing answer shows as a marked gap, and an answer replaces it", () => {
  const p = samplePack();
  assert.match(fill(p.docs.onepager, valuesOf(p, nobody)), /\[To add: how much to raise\]/);
  assert.ok(gaps(p, nobody).includes("How much to raise"));
  const q = samplePack({ answers: { raise: "₹1 crore", instrument: "Equity", runway: "18 months" } });
  assert.match(fill(q.docs.onepager, valuesOf(q, nobody)), /₹1 crore/);
  assert.ok(!gaps(q, nobody).includes("How much to raise"));
  assert.match(JSON.stringify(drawDeck(p, nobody)), /To add: how much to raise/);
  assert.doesNotMatch(JSON.stringify(drawDeck(q, nobody)), /To add: how much to raise/);
  assert.equal(fill("{{unknown}} {{constructor}}", valuesOf(p, nobody)), "{{unknown}} {{constructor}}");
  assert.deepEqual(runs("a **b** [To add: c]"), [{ text: "a " }, { text: "b", bold: true }, { text: " " }, { text: "[To add: c]", gap: true }]);
});

test("a deck says Draft until it is marked ready, and a deck on hold can't lose its warning", () => {
  assert.equal(stampOf({ hold: "", ready: false }), "Draft");
  assert.equal(stampOf({ hold: "", ready: true }), "Confidential");
  assert.equal(stampOf({ hold: "Wait", ready: true }), "Draft, not for sharing");
});

test("words and money read naturally", () => {
  assert.deepEqual(["home", "family", "company", "day"].map(plural), ["homes", "families", "companies", "days"]);
  assert.deepEqual([999, 99_950, 9_994_999, 9_995_000, -250_000].map(rupees), ["₹999", "₹1 lakh", "₹99.9 lakh", "₹1 crore", "-₹2.5 lakh"]);
});

test("the PowerPoint file has every slide, its notes, a real table, a real chart and the app's colours", async () => {
  const p = samplePack();
  const zip = await JSZip.loadAsync(await buildPptx(p, drawDeck(p, nobody), pics));
  const names = Object.keys(zip.files);
  assert.equal(names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length, p.slides.length);
  assert.ok(names.some((n) => /^ppt\/charts\/chart\d*\.xml$/.test(n)));
  const read = (n: string) => zip.file(n)!.async("string");
  assert.match(await read("ppt/slides/slide7.xml"), /<a:tbl>/);
  assert.match(await read("ppt/slides/slide1.xml"), /A sample &amp; a &lt;test&gt;/);
  assert.match(await read("ppt/notesSlides/notesSlide1.xml"), /Hello/);
  assert.match(await read("ppt/theme/theme1.xml"), /0B7A5C/);
});
