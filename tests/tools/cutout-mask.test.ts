import assert from "node:assert/strict";
import { test } from "node:test";
import { SIDE, subjectBox, toInput, toMask } from "@/lib/tools/cutout-mask";

const square = (from: number, to: number) => Float32Array.from({ length: SIDE * SIDE }, (_, p) => (p % SIDE >= from && p % SIDE < to && p >= from * SIDE && p < to * SIDE ? 0.9 : 0.02));

test("lays the colours out one after another, scaled to the brightest", () => {
  const input = toInput(new Uint8ClampedArray(SIDE * SIDE * 4).fill(100));
  assert.equal(input.length, SIDE * SIDE * 3);
  assert.ok(Math.abs(input[0] - (1 - 0.485) / 0.229) < 1e-5);
  assert.ok(Math.abs(input[SIDE * SIDE * 2] - (1 - 0.406) / 0.225) < 1e-5);
});

test("a subject is solid and the rest is clear", () => {
  const mask = toMask(square(100, 200))!;
  assert.equal(mask[0], 0);
  assert.equal(mask[150 * SIDE + 150], 255);
});

test("a picture where nothing stands out has no mask", () => {
  assert.equal(toMask(new Float32Array(SIDE * SIDE).fill(0.5)), null);
  assert.equal(toMask(new Float32Array(SIDE * SIDE).fill(0.01)), null);
});

test("looks again only when the subject is small in the picture", () => {
  const box = subjectBox(toMask(square(100, 200))!)!;
  assert.deepEqual([box.x, box.y, box.w, box.h].map((v) => Math.round(v * SIDE)), [85, 85, 130, 130]);
  assert.equal(subjectBox(toMask(square(5, 315))!), null);
});
