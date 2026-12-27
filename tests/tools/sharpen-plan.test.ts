import assert from "node:assert/strict";
import { test } from "node:test";
import { pieces, shrinkFor, workSize } from "@/lib/tools/sharpen-plan";

test("the pieces cover every point of a picture once, and stay inside it", () => {
  for (const [w, h] of [[16, 16], [224, 225], [900, 667], [1000, 20]]) {
    const seen = new Uint8Array(w * h);
    for (const { x, y, w: width, h: height, keep } of pieces(w, h)) {
      assert.ok(x >= 0 && y >= 0 && x + width <= w && y + height <= h && width <= 256 && height <= 256);
      assert.ok(keep.x >= x && keep.y >= y && keep.x + keep.w <= x + width && keep.y + keep.h <= y + height);
      for (let r = keep.y; r < keep.y + keep.h; r++) for (let c = keep.x; c < keep.x + keep.w; c++) seen[r * w + c]++;
    }
    assert.ok(seen.every((n) => n === 1), `${w}x${h}`);
  }
});

test("a sharp photo isn't shrunk, a blurry one is, and more when blurrier", () => {
  assert.equal(shrinkFor([0.2, 0.31, 0.45, 0.53, 0.63, 0.69, 0.8]), 1);
  assert.equal(shrinkFor([0.003, 0.006, 0.008, 0.011, 0.041, 0.11, 0.3]), 3);
  assert.equal(shrinkFor([0.01, 0.01, 0.01, 0.02, 0.03, 0.04, 0.2]), 4);
});

test("the working size never passes the limit and keeps its shape", () => {
  assert.deepEqual(workSize(800, 600, 2, 600_000), { w: 400, h: 300 });
  const big = workSize(4000, 3000, 1, 600_000);
  assert.ok(big.w * big.h < 601_000 && Math.abs(big.w / big.h - 4 / 3) < 0.01);
});
