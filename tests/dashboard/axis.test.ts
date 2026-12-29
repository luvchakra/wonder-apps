import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TimeChart } from "../../src/components/dashboard/charts";
import { daysWithData, fitAxis } from "../../src/lib/dashboard/axis";

test("the scale ends close to the highest value, in round and, for counts, whole steps", () => {
  assert.deepEqual(fitAxis([8, 7, 3, 0], { whole: true }).ticks, [0, 2, 4, 6, 8]);
  assert.deepEqual(fitAxis([3], { whole: true }).ticks, [0, 1, 2, 3]);
  assert.deepEqual(fitAxis([1], { whole: true }).ticks, [0, 1]);
  assert.deepEqual(fitAxis([0, 0], { whole: true }).ticks, [0, 1]);
  assert.deepEqual(fitAxis([]).ticks, [0, 0.5, 1]);
  assert.deepEqual(fitAxis([99], { cap: 100 }).ticks, [0, 25, 50, 75, 100]);
  for (const max of [1, 2, 3, 5, 7, 11, 13, 26, 51, 99, 101, 640, 1234, 98765]) {
    const { lo, hi, ticks } = fitAxis([0, max], { whole: true });
    assert.ok(lo === 0 && hi >= max && max / hi > 0.66 && ticks.length <= 6 && ticks.every(Number.isInteger), `${max}: ${ticks}`);
  }
});

test("only a line may start above zero, and only when all its values are high", () => {
  assert.deepEqual(fitAxis([90, 98], { fromZero: false, cap: 100 }).ticks, [90, 92, 94, 96, 98]);
  assert.equal(fitAxis([90, 98]).lo, 0);
  assert.equal(fitAxis([10, 98], { fromZero: false }).lo, 0);
  assert.equal(fitAxis([98, 98], { fromZero: false }).lo, 0);
});

test("a line chart starts on the first day with data and shows lines that run over each other", () => {
  const days = ["2026-10-18", "2026-10-19", "2026-12-28", "2026-12-29"];
  assert.deepEqual(daysWithData(days, [[null, null, 8, 7], [null, null, null, 0]]), [2, 4]);
  assert.deepEqual(daysWithData(days, [[null, null, null, null]]), [0, 4]);
  const line = (name: string, color: string, values: (number | null)[]) => ({ name, color, values });
  const html = renderToStaticMarkup(createElement(TimeChart, { days, format: "int", label: "t", series: [line("A", "#111111", [null, null, 8, 7]), line("B", "#222222", [null, null, 0, 0]), line("C", "#333333", [null, null, 0, 0]), line("D", "#444444", [null, null, null, 0])] }));
  const marks = [...html.matchAll(/<text[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(marks, ["0", "2", "4", "6", "8", "28 Dec", "29 Dec"]);
  assert.equal(html.match(/stroke-dasharray/g)?.length, 2); // B and C share a stretch
  assert.match(html, /<path d="[^"]*Z" fill="#444444"/); // D's day is a slice of the point they share
});
