import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { FILES_HOST } from "@/content/files-host";
import { blur, cleanEdge, clearHaze, dropSpecks, fillFrom, keptTooMuch, MODELS, onlyBeside, sides, solidify, subjectBox, toInput, toMask } from "@/lib/tools/cutout-mask";

const SIDE = MODELS.quick.side;
const square = (from: number, to: number) => Float32Array.from({ length: SIDE * SIDE }, (_, p) => (p % SIDE >= from && p % SIDE < to && p >= from * SIDE && p < to * SIDE ? 0.9 : 0.02));
const at = (x: number, y: number) => y * SIDE + x;

test("lays the colours out one after another, the way each model was trained", () => {
  const grey = (kind: "quick" | "fine") => toInput(new Uint8ClampedArray(MODELS[kind].side ** 2 * 4).fill(100), kind);
  const quick = grey("quick");
  assert.equal(quick.length, SIDE * SIDE * 3);
  assert.ok(Math.abs(quick[0] - (1 - 0.485) / 0.229) < 1e-5);
  assert.ok(Math.abs(quick[SIDE * SIDE * 2] - (1 - 0.406) / 0.225) < 1e-5);
  assert.ok(Math.abs(grey("fine")[0] - 100 / 255) < 1e-6);
});

test("a subject is solid and the rest is clear", () => {
  const mask = toMask(square(100, 200), "quick")!;
  assert.equal(mask[0], 0);
  assert.equal(mask[at(150, 150)], 255);
});

test("a picture where nothing stands out has no mask", () => {
  assert.equal(toMask(new Float32Array(SIDE * SIDE).fill(0.5), "quick"), null);
  assert.equal(toMask(new Float32Array(SIDE * SIDE).fill(0.01), "quick"), null);
  // The fine model's faint guesses on a plain wall.
  assert.equal(toMask(Float32Array.from({ length: 100 }, (_, i) => (i / 100) * 0.46), "fine"), null);
});

test("looks again only when the subject is small in the picture", () => {
  const box = subjectBox(toMask(square(100, 200), "quick")!, SIDE)!;
  assert.deepEqual([box.x, box.y, box.w, box.h].map((v) => Math.round(v * SIDE)), [85, 85, 130, 130]);
  assert.equal(subjectBox(toMask(square(5, 315), "quick")!, SIDE), null);
  assert.equal(subjectBox(new Uint8ClampedArray(SIDE * SIDE), SIDE), null);
});

test("averages count only what is inside the picture", () => {
  assert.deepEqual([...blur(new Float32Array(35).fill(1), 7, 5, 3)], Array(35).fill(1));
  assert.deepEqual([...blur(Float32Array.of(0, 0, 3, 0, 0), 5, 1, 1)], [0, 1, 1, 1, 0]);
  // Reaching further than the picture is wide.
  assert.deepEqual([...blur(Float32Array.of(1, 2, 3), 3, 1, 64)], [2, 2, 2]);
});

test("a half see-through patch inside the subject becomes solid; soft edges and loose hair stay soft", () => {
  const mask = toMask(square(60, 260), "quick")!;
  for (let y = 150; y < 158; y++) for (let x = 150; x < 158; x++) mask[at(x, y)] = 150;
  for (let y = 100; y < 200; y++) mask[at(260, y)] = 90;
  for (let x = 262; x < 300; x++) mask[at(x, 150)] = 120;
  const out = solidify(mask, SIDE);
  assert.ok(out[at(154, 154)] > 245);
  assert.ok(out[at(260, 150)] < 130);
  assert.equal(out[at(290, 150)], 120);
  assert.equal(out[at(10, 10)], 0);
});

test("the quick model fills what the fine one doubted, but not a hole it saw", () => {
  const fine = toMask(square(60, 260), "quick")!;
  const hint = fine.slice();
  for (let y = 150; y < 156; y++) for (let x = 100; x < 106; x++) [fine[at(x, y)], fine[at(x + 60, y)]] = [60, 0];
  const out = fillFrom(fine, hint, SIDE);
  assert.ok(out[at(103, 153)] > 240);
  assert.equal(out[at(163, 153)], 0);
});

test("a thing the fine model doesn't know is taken whole from the quick one", () => {
  const hint = toMask(square(100, 200), "quick")!;
  const unsure = hint.map((v) => (v ? 60 : 0));
  assert.equal(fillFrom(unsure, hint, SIDE)[at(101, 101)], 255);
  // A wheel: rim and spokes found, clear between them. The quick model's solid disc is wrong.
  const wheel = hint.map((v, p) => (v && p % 10 < 2 ? 255 : v && p % 10 < 4 ? 60 : 0));
  assert.equal(fillFrom(wheel, hint, SIDE)[at(157, 150)], 0);
});

test("faint patches away from the subject go", () => {
  const mask = toMask(square(100, 200), "quick")!;
  for (let y = 150; y < 200; y++) for (let x = 200; x < 300; x++) mask[at(x, y)] = 60;
  const out = clearHaze(mask, SIDE);
  assert.deepEqual([out[at(280, 170)], out[at(200, 170)], out[at(150, 150)]], [0, 60, 255]);
});

test("leaves out the ground a small subject stands on, only when the quick model is sure", () => {
  const hint = toMask(square(130, 180), "quick")!;
  const fine = toMask(square(100, 220), "quick")!;
  assert.equal(keptTooMuch(fine, hint), true);
  const out = onlyBeside(fine, hint, SIDE);
  assert.deepEqual([out[at(150, 150)], out[at(110, 110)]], [255, 0]);
  // The ground right at its feet goes too.
  const close = onlyBeside(fine, hint, SIDE, true);
  const kept = (mask: Uint8ClampedArray) => mask.filter((v) => v > 127).length;
  assert.equal(close[at(150, 150)], 255);
  assert.ok(kept(close) < kept(out) && Math.abs(kept(close) - kept(hint)) < kept(hint) * 0.1);
  // Hair the quick model only half saw.
  assert.equal(keptTooMuch(fine, hint.map((v, p) => (v || p % 7 || !fine[p] ? v : 100))), false);
  assert.equal(keptTooMuch(fine, fine), false);
});

test("specks go, parts of the subject stay", () => {
  const mask = toMask(square(100, 200), "quick")!;
  mask[at(20, 20)] = 255;
  for (let y = 250; y < 260; y++) for (let x = 250; x < 260; x++) mask[at(x, y)] = 255;
  const out = dropSpecks(mask, SIDE);
  assert.deepEqual([out[at(20, 20)], out[at(255, 255)], out[at(150, 150)]], [0, 255, 255]);
});

test("the background's colour is taken out of a soft edge", () => {
  // Red on green, with a column where the camera mixed them half and half.
  const [w, h] = [40, 10];
  const photo = new Uint8ClampedArray(w * h * 4);
  const mask = new Uint8ClampedArray(w * h);
  const share = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const a = p % w < 20 ? 1 : p % w === 20 ? 0.5 : 0;
    photo.set([200 * a, 180 * (1 - a), 0, 255], p * 4);
    mask[p] = share[p * 4 + 3] = a * 255;
  }
  const { subject, background } = sides(photo, mask, w, h);
  cleanEdge(photo, share, subject, background);
  const [r, g] = photo.slice((5 * w + 20) * 4);
  assert.ok(r > 190 && g < 10, `${r} ${g}`);
  assert.deepEqual([...photo.slice(0, 3)], [200, 0, 0]);
  assert.deepEqual([...photo.slice((w - 1) * 4, w * 4 - 1)], [0, 180, 0]);
});

test("the worker and the security policy name the same file host", () => {
  // The worker is a plain file, so it can't import the address.
  assert.ok(readFileSync("public/cutout/worker.mjs", "utf8").includes(`const HOST = "${FILES_HOST}";`));
});
