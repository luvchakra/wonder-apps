import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWonderCreator } from "../src/lib/tracker-parsers";

const table = "\n## Core\n\n| # | Item | Status |\n|---|---|---|\n| 1 | A | Done (provider-gated) |\n| 2 | B | In progress |\n| 3 | C | Not started |\n";

test("Wonder Creator's stated update date is read, and never guessed", () => {
  assert.equal(parseWonderCreator(`# P0\n\nLast updated: 24 December 2026\n${table}`).lastUpdated, "2026-12-24");
  assert.equal(parseWonderCreator(`# P0\n${table}`).lastUpdated, null);
  const [row] = parseWonderCreator(`# P0\n${table}`).rows;
  assert.deepEqual([row.total, row.done, row.partial, row.notStarted], [3, 1, 1, 1]);
});
