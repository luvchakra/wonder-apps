import assert from "node:assert/strict";
import { test } from "node:test";
import { aiLimitAlerts } from "../../src/lib/dashboard/ai-limit";
import { notThereYet } from "../../src/lib/dashboard/db";
import { appBySlug } from "../../src/lib/dashboard/registry";
import type { AppSnapshot, MetricResult } from "../../src/lib/dashboard/types";

const TZ = "Asia/Kolkata";
const now = new Date("2026-01-15T12:00:00Z");
const snap = (used: number | null, fetchedAt = "2026-01-15T08:00:00Z"): Record<string, AppSnapshot> => {
  const stats = { "ai-month-used": used, "ai-month-spent": 5.02, "ai-month-limit": 5 };
  const results = Object.fromEntries(Object.entries(stats).map(([id, value]) => [id, { id, kind: "stat", value, prev: null } as MetricResult]));
  return { wonderworks: { slug: "wonderworks", status: "ok", results, fetchedAt } };
};

test("the alert shows once the monthly AI limit is reached, and not before", () => {
  assert.deepEqual(aiLimitAlerts(snap(100), TZ, now), [{ slug: "wonderworks", spent: 5.02, limit: 5, asOf: "2026-01-15T08:00:00Z" }]);
  assert.deepEqual(aiLimitAlerts(snap(99), TZ, now), []);
  assert.deepEqual(aiLimitAlerts(snap(null), TZ, now), []);
});

test("numbers from an earlier month, or none at all, raise no alert", () => {
  assert.deepEqual(aiLimitAlerts(snap(100, "2025-12-31T08:00:00Z"), TZ, now), []);
  assert.deepEqual(aiLimitAlerts({ wonderworks: { ...snap(100).wonderworks, results: {} } }, TZ, now), []);
});

test("only a missing view leaves an optional metric out; anything else still counts as an error", () => {
  const metrics = appBySlug("wonderworks")!.metrics;
  const limit = metrics.find((m) => m.id === "ai-month-used")!;
  assert.equal(notThereYet(limit, { code: "42P01" }), true);
  assert.equal(notThereYet(limit, { code: "42501" }), false);
  assert.equal(notThereYet(metrics.find((m) => m.id === "total-accounts")!, { code: "42P01" }), false);
});
