import assert from "node:assert/strict";
import { test } from "node:test";
import { layOut, PAPERS } from "../../src/lib/tools/sheet";

test("photos fill the paper, stay inside its edge and never overlap", () => {
  for (const [paper, w, h, count] of [
    ["4x6", 35, 45, 8],
    ["4x6", 50.8, 50.8, 2],
    ["a4", 35, 45, 30],
  ] as const) {
    const { width, height, spots } = layOut(PAPERS[paper], w, h);
    assert.equal(spots.length, count, `${paper} ${w}x${h}`);
    for (const [x, y] of spots) assert.ok(x >= PAPERS[paper].edge - 0.01 && y >= PAPERS[paper].edge - 0.01 && x + w <= width && y + h <= height);
    for (const [i, [x, y]] of spots.entries()) for (const [a, b] of spots.slice(i + 1)) assert.ok(Math.abs(x - a) >= w || Math.abs(y - b) >= h);
  }
  assert.equal(layOut(PAPERS["4x6"], 180, 180).spots.length, 0);
});
