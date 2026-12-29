import assert from "node:assert/strict";
import { test } from "node:test";
import { pageAt, sizeFrom } from "../../src/lib/marketing/pages";

test("an empty list is one empty page", () => {
  assert.deepEqual(pageAt(0, 10, 0), { page: 1, pages: 1, start: 0, end: 0, at: 0 });
  assert.deepEqual(pageAt(0, 10, 30), { page: 1, pages: 1, start: 0, end: 0, at: 0 });
});

test("a list that just fits is one page, one more video makes two", () => {
  assert.deepEqual(pageAt(10, 10, 0), { page: 1, pages: 1, start: 0, end: 10, at: 0 });
  assert.equal(pageAt(11, 10, 0).pages, 2);
});

test("a page in the middle, and a short last one", () => {
  assert.deepEqual(pageAt(112, 10, 10), { page: 2, pages: 12, start: 10, end: 20, at: 10 });
  assert.deepEqual(pageAt(112, 10, 110), { page: 12, pages: 12, start: 110, end: 112, at: 110 });
});

test("a list that became shorter shows its last page, from its first video", () => {
  assert.deepEqual(pageAt(38, 10, 50), { page: 4, pages: 4, start: 30, end: 38, at: 30 });
  assert.deepEqual(pageAt(40, 10, 40), { page: 4, pages: 4, start: 30, end: 40, at: 30 });
});

test("another number per page keeps the first video that was shown, and going back returns to its page", () => {
  const { at } = pageAt(112, 10, 30);
  for (const size of [5, 15, 20, 50]) {
    const p = pageAt(112, size, at);
    assert.ok(p.start <= 30 && 30 < p.end, `${size} per page`);
    assert.equal(p.at, 30);
  }
  assert.equal(pageAt(112, 20, at).page, 2);
  assert.equal(pageAt(112, 10, pageAt(112, 50, at).at).page, 4);
});

test("every video is on exactly one page", () => {
  const seen: number[] = [];
  for (let at = 0; at < 37; at += 15) { const p = pageAt(37, 15, at); for (let i = p.start; i < p.end; i++) seen.push(i); }
  assert.deepEqual(seen, Array.from({ length: 37 }, (_, i) => i));
});

test("a missing or wrong remembered number gives the usual one", () => {
  assert.equal(sizeFrom("50"), 50);
  for (const wrong of [null, "", "0", "7", "-5", "1e1", "NaN", "ten", "{}"]) assert.equal(sizeFrom(wrong), 10);
});
