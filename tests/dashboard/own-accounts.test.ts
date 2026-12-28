import assert from "node:assert/strict";
import { test } from "node:test";
import { countsOwnAccounts, OWN_ACCOUNTS, sinceLeftOut } from "../../src/lib/dashboard/own-accounts";
import type { AppSnapshot } from "../../src/lib/dashboard/types";

const snap = (value: number | null | undefined, over: Partial<AppSnapshot> = {}): AppSnapshot => ({
  slug: "wonderhome", status: "ok", fetchedAt: "2026-12-28T00:00:00Z",
  results: value === undefined ? {} : { [OWN_ACCOUNTS]: { id: OWN_ACCOUNTS, kind: "stat", value, prev: null } }, ...over,
});

test("an app is marked until none of its tables count our own accounts", () => {
  assert.deepEqual([snap(undefined), snap(3), snap(null), snap(0)].map(countsOwnAccounts), [true, true, true, false]);
  // Nothing to mark: no numbers, or this site's own totals.
  assert.deepEqual([undefined, snap(undefined, { status: "unreachable" }), snap(undefined, { slug: "wonderapps" })].map(countsOwnAccounts), [false, false, false]);
});

test("trends start on the first day without our own accounts", () => {
  const day = (own?: number) => ({ users: 5, ...(own === undefined ? {} : { [OWN_ACCOUNTS]: own }) });
  const before = { "2026-12-26": day(), "2026-12-27": day(2) };
  assert.deepEqual(sinceLeftOut(before), before);
  assert.deepEqual(Object.keys(sinceLeftOut({ ...before, "2026-12-28": day(0), "2026-12-29": day(0) })), ["2026-12-28", "2026-12-29"]);
});
