import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ToolsCard } from "../../src/components/dashboard/ToolsCard";
import type { AppSnapshot } from "../../src/lib/dashboard/types";

const snap: AppSnapshot = {
  slug: "wonderapps",
  status: "ok",
  note: "Counting began on 29 December 2026.",
  fetchedAt: "2026-12-28T14:42:00Z",
  results: {
    visits: { id: "visits", kind: "stat", value: 36, prev: null },
    "tools-opened": { id: "tools-opened", kind: "stat", value: 33, prev: null },
    "app-clicks": { id: "app-clicks", kind: "stat", value: 0, prev: null },
    "tools-finished-by": { id: "tools-finished-by", kind: "breakdown", items: [{ label: "Compress image", value: 2 }] },
  },
};
const text = (s: AppSnapshot | undefined) => renderToStaticMarkup(createElement(ToolsCard, { snap: s, range: "7d" }));

test("the overview shows the free tools' numbers; one that isn't known is a dash, never zero", () => {
  const html = text(snap);
  const shown = [...html.matchAll(/<dt[^>]*>([^<]+)<\/dt><dd[^>]*>(?:<a[^>]*>)?([^<]+)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(shown, [["Visits", "36"], ["Tools opened", "33"], ["Tools finished", "—"], ["Clicks to apps", "0"]]);
  assert.match(html, /href="\/dashboard\/wonderapps\?range=7d&amp;open=engagement#engagement"[^>]*>33</); // each number opens its part of the page
  assert.match(html, /Counting began on 29 December 2026/);
  assert.match(html, /visits, not accounts/);
  assert.match(html, /Compress image \(2\)/);
  assert.match(html, /href="\/dashboard\/wonderapps\?range=7d"/);
  assert.equal(text(undefined), "");
});
