import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readUsage } from "../scripts/hosting-usage.mjs";

const cpu = (days: number[], used = days.reduce((a, b) => a + b, 0)) => ({
  allowances: [{ name: "Active CPU", used, included: 4, unit: "hours", periods: days.map((used, i) => ({ periodKey: `d${i}`, used })) }],
});

test("a quiet account needs no look", () => {
  const [r] = readUsage(cpu(Array(31).fill(0.02)));
  assert.equal(r.look, false);
  assert.equal(r.runsOutIn, null);
});

test("fast growth is noticed while little is used", () => {
  const [r] = readUsage(cpu([...Array(27).fill(0), 0.3, 0.3, 0.3, 0.2]));
  assert.ok(r.percent < 30);
  assert.equal(r.runsOutIn, 10);
  assert.equal(r.look, true);
});

test("half used is worth a look, and used up says so", () => {
  assert.equal(readUsage(cpu(Array(31).fill(0), 2))[0].look, true);
  assert.equal(readUsage(cpu(Array(31).fill(0), 4))[0].runsOutIn, 0);
});

test("an answer without allowances is an error, never zero use", () => {
  assert.throws(() => readUsage({}));
});

test("public pages use QuietLink, so opening one doesn't ask the server for the rest", () => {
  const files = ["src/app", "src/components"].flatMap((d) => readdirSync(d, { recursive: true, encoding: "utf8" }).map((f) => join(d, f)));
  const loud = files.filter((f) => f.endsWith(".tsx") && !f.includes("dashboard") && !f.endsWith("QuietLink.tsx") && readFileSync(f, "utf8").includes('from "next/link"'));
  assert.deepEqual(loud, []);
});
