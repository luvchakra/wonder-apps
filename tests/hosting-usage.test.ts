import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { test } from "node:test";
import { readUsage, withRetries } from "../scripts/hosting-usage.mjs";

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

test("it runs when started through a linked folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "usage-"));
  try {
    symlinkSync(resolve("scripts"), join(dir, "linked"));
    writeFileSync(join(dir, "npx"), `#!/bin/sh\necho '${JSON.stringify(cpu(Array(31).fill(0.02)))}'\n`);
    chmodSync(join(dir, "npx"), 0o755);
    const run = spawnSync(process.execPath, [join(dir, "linked", "hosting-usage.mjs")], { encoding: "utf8", env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` } });
    assert.match(run.stdout, /^ok {3}Active CPU: 15\.5%/);
    assert.equal(run.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a refused read is tried again, and one that keeps failing is an error", async () => {
  let calls = 0;
  const waited: number[] = [];
  const wait = async (ms: number) => void waited.push(ms);
  const third = () => {
    if (++calls < 3) throw new Error("403");
    return "read";
  };
  assert.equal(await withRetries(third, [1, 2, 3], wait), "read");
  assert.deepEqual(waited, [1, 2]);
  await assert.rejects(withRetries(() => { throw new Error("403"); }, [1, 2], wait), /403/);
});

test("public pages use QuietLink, so opening one doesn't ask the server for the rest", () => {
  const files = ["src/app", "src/components"].flatMap((d) => readdirSync(d, { recursive: true, encoding: "utf8" }).map((f) => join(d, f)));
  const loud = files.filter((f) => f.endsWith(".tsx") && !f.includes("dashboard") && !f.endsWith("QuietLink.tsx") && readFileSync(f, "utf8").includes('from "next/link"'));
  assert.deepEqual(loud, []);
});
