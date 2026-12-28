import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { MENU, whereIs } from "../../src/lib/dashboard/menu";

const APP = "src/app/dashboard/(app)";
const VIEWS = ["plan", "youtube", "instagram", "activities", "analysis", "members", "controls"];
const views = MENU.flatMap((s) => (s.pages.length ? s.pages.flatMap((p) => (p.also ?? [p]).map((v) => v.href)) : [s.href]));

test("every dashboard page is in the menu, or belongs to one that is", () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name === "page.tsx" ? [dir.slice(APP.length)] : []));
  const paths = walk(APP).flatMap((p) => (p === "/marketing/[view]" ? VIEWS.map((v) => `/marketing/${v}`) : [p.replace(/\[\w+\]/g, "sample")]));
  assert.ok(paths.length > 25);
  for (const p of paths) assert.ok(whereIs(`/dashboard${p}`), p);
  for (const p of paths.filter((x) => !x.includes("sample") && x)) assert.ok(views.includes(`/dashboard${p}`), `${p} can't be reached`);
});

test("every menu address has a page, and no address is listed twice", () => {
  assert.equal(new Set(views).size, views.length);
  for (const v of views.filter((x) => x !== "/dashboard/wonderapps")) {
    const p = v.slice("/dashboard".length);
    assert.ok(existsSync(`${APP}${p}/page.tsx`) || VIEWS.some((x) => p === `/marketing/${x}`), v);
  }
});

test("a page below another keeps its entry open", () => {
  const at = (p: string) => { const w = whereIs(p)!; return [w.section.label, w.page?.label]; };
  assert.deepEqual(at("/dashboard"), ["Home", undefined]);
  assert.deepEqual(at("/dashboard/tickets/ARK-11"), ["Tickets", "List"]);
  assert.deepEqual(at("/dashboard/tickets/changes/7"), ["Tickets", "Changes"]);
  assert.deepEqual(at("/dashboard/wonderid"), ["Apps", "Numbers"]);
  assert.deepEqual(at("/dashboard/marketing/instagram"), ["Marketing", "Channels"]);
  assert.deepEqual(at("/dashboard/newsletter"), ["Settings", "Emails"]);
  assert.deepEqual(at("/dashboard/plans/shortlist"), ["Plans", "Go to market"]);
});
