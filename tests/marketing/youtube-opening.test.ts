import assert from "node:assert/strict";
import { test } from "node:test";
import { onOpening } from "../../src/lib/marketing/youtube/opening";

/** The page, as far as its opening goes. */
function page(stale: (boolean | null)[], front = true) {
  const p = { front, gone: false, loads: 0, reads: 0, turn: () => {} };
  const done = onOpening({
    load: async () => { const s = stale[Math.min(p.loads++, stale.length - 1)]; return s === null ? null : { stale: s }; },
    read: async () => { p.reads++; },
    front: () => p.front, change: () => new Promise((r) => { p.turn = r; }), gone: () => p.gone,
  });
  return { p, done };
}
const tick = () => new Promise((r) => setImmediate(r));

test("opening the page asks for one reading when the last is old, and for none otherwise", async () => {
  for (const [stale, reads] of [[true, 1], [false, 0], [null, 0]] as const) {
    const { p, done } = page([stale]);
    await done;
    assert.deepEqual([p.reads, p.loads], [reads, 1]);
  }
});

test("a page in the background asks for nothing until it is looked at, and then looks again first", async () => {
  const { p, done } = page([true, true], false);
  await tick();
  p.turn(); await tick();
  assert.deepEqual([p.reads, p.loads], [0, 1]);
  p.front = true; p.turn(); await done;
  assert.deepEqual([p.reads, p.loads], [1, 2]);
  const other = page([true, false], false);
  await tick();
  other.p.front = true; other.p.turn(); await other.done;
  assert.equal(other.p.reads, 0, "somebody else had it read meanwhile");
});

test("a page that was left asks for nothing", async () => {
  const { p, done } = page([true], false);
  await tick();
  p.gone = true; p.front = true; p.turn(); await done;
  assert.equal(p.reads, 0);
});
