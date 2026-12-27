import assert from "node:assert/strict";
import { test } from "node:test";
import { choose, END, lastTime, sentences, spectrogram, stuck } from "../../public/listen/speech.mjs";
import { asParagraphs, clock, level, pieces, RATE, withTimes } from "@/lib/tools/listen-text";

const ZERO = 50364;
const tone = (seconds: number, loud: number, hz = 440) => Float32Array.from({ length: seconds * RATE }, (_, i) => loud * Math.sin((2 * Math.PI * hz * i) / RATE));
const join = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap((p) => [...p]));
const loudest = (sound: Float32Array) => sound.reduce((a, b) => Math.max(a, Math.abs(b)), 0);

test("a tone lights up its own band of the picture, and silence after it stays dark", () => {
  const picture: Float32Array = spectrogram(tone(2, 0.5));
  const at = (moment: number) => Array.from({ length: 80 }, (_, band) => picture[band * 3000 + moment]);
  const now = at(100);
  assert.equal(picture.length, 240_000);
  assert.equal(now.indexOf(Math.max(...now)), 11); // 440 Hz: 13.2 on the scale of 80 bands up to 8000 Hz.
  assert.ok(Math.max(...at(1000)) < Math.max(...now) - 1.5);
});

test("a long recording is cut at the pauses, whole, and silent pieces are left out", () => {
  const sound = join(tone(20, 0.3), new Float32Array(RATE), tone(20, 0.3), new Float32Array(60 * RATE), tone(5, 0.3));
  const cut = pieces(sound);
  assert.ok(cut.every(({ from, to }) => to - from <= 28 * RATE));
  assert.ok(cut[0].to >= 20 * RATE && cut[0].to <= 21 * RATE, String(cut[0].to / RATE));
  const covered = (second: number) => cut.some(({ from, to }) => from <= second * RATE && to > second * RATE);
  for (const second of [0, 10, 19, 22, 40, 102, 105]) assert.ok(covered(second), String(second));
  assert.ok(!covered(70));
});

test("a soft voice after a loud one is raised; the quiet between is not", () => {
  const sound = join(tone(4, 0.5), new Float32Array(6 * RATE).fill(0.0001), tone(4, 0.002));
  level(sound);
  assert.ok(loudest(sound.subarray(0, 2 * RATE)) < 0.51);
  assert.ok(loudest(sound.subarray(12 * RATE)) > 0.1);
  assert.ok(loudest(sound.subarray(7 * RATE - 1000, 7 * RATE)) < 0.001);
});

test("the next token follows the rules for time marks", () => {
  const scores = (best: Record<number, number>) => {
    const row = new Float32Array(51865);
    for (const [id, score] of Object.entries(best)) row[Number(id)] = score;
    return row;
  };
  // The first is always a time, however likely a word is.
  assert.equal(choose(scores({ 300: 30, [ZERO + 5]: 10 }), []), ZERO + 5);
  // After an opening time come words; after a closing time, a new time or the end.
  assert.equal(choose(scores({ 300: 20, [ZERO + 9]: 30 }), [ZERO]), 300);
  assert.equal(choose(scores({ 300: 30, [ZERO + 100]: 20 }), [ZERO, 300, ZERO + 100]), ZERO + 100);
  // Time never runs back.
  assert.equal(choose(scores({ [ZERO + 10]: 30, [ZERO + 120]: 20 }), [ZERO, 300, ZERO + 100, ZERO + 100, 301]), ZERO + 120);
});

test("saying the same over and over is noticed; ordinary speech is not", () => {
  assert.ok(stuck([ZERO, 5, 6, 5, 6, 5, 6, 5, 6, 5, 6, 5, 6]));
  assert.ok(!stuck([ZERO, 5, 6, 7, 5, 6, 8, 9, 5, 5]));
});

test("tokens become sentences with their place in the recording", () => {
  const words = ["ĠHello", "Ġthere", ".", "Ã", "©"];
  const said = [ZERO, 0, 1, 2, ZERO + 100, ZERO + 150, 0, 3, 4, ZERO + 200, END];
  assert.deepEqual(sentences(said, words, 60, 28), [
    { from: 60, to: 62, text: "Hello there." },
    { from: 63, to: 64, text: "Helloé" },
  ]);
  assert.equal(lastTime(said), 4);
  assert.equal(lastTime([ZERO, 0, 1]), undefined);
});

test("text runs on, breaks at a pause, and can show times", () => {
  const found = [
    { from: 0, to: 2, text: "Good morning." },
    { from: 2.2, to: 4, text: "Let us begin." },
    { from: 65, to: 70, text: "Any questions?" },
  ];
  assert.equal(asParagraphs(found), "Good morning. Let us begin.\n\nAny questions?");
  assert.equal(withTimes(found), "[0:00] Good morning.\n[0:02] Let us begin.\n[1:05] Any questions?");
  assert.equal(clock(3725), "1:02:05");
});
