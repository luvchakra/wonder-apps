import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { APP_TABS, appTab, MORE, SHARED, TABS, whereIs } from "../../src/lib/dashboard/menu";

const APP = "src/app/dashboard/(app)";
const VIEWS = ["plan", "youtube", "instagram", "activities", "analysis", "members", "controls", "upload"];
const all = TABS.flatMap((tab) => tab.modules.flatMap((module) => module.views.map((view) => ({ tab, module, view }))));
const pathOf = (href: string) => href.split("?")[0];

test("every dashboard page is in the menu, opens from a page that is, or is listed under More pages", () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name === "page.tsx" ? [dir.slice(APP.length)] : []));
  const paths = walk(APP).flatMap((p) => (p === "/marketing/[view]" ? VIEWS.map((v) => `/marketing/${v}`) : [p])).map((p) => `/dashboard${p}`);
  assert.ok(paths.length > 25);
  const listed = new Set([...all.flatMap(({ view }) => [pathOf(view.href), ...(view.at ?? [])]), ...MORE.map((m) => m.href)]);
  for (const p of paths.filter((x) => !x.includes("["))) assert.ok(listed.has(p), `${p} can't be reached`);
});

test("every address in the menu has a page, and opens its own tab, module and view", () => {
  assert.equal(new Set(all.map((x) => x.view.href)).size, all.length);
  for (const { tab, module, view } of all) {
    const [path, query] = view.href.split("?");
    const p = path.slice("/dashboard".length);
    assert.ok(existsSync(`${APP}${p}/page.tsx`) || VIEWS.some((x) => p === `/marketing/${x}`) || [`/${tab.key}`, "/wonderapps"].includes(p) || /^\/(pitch|development)\/\w+$/.test(p), view.href);
    const at = whereIs(path, new URLSearchParams(query).get("app"));
    assert.deepEqual([at.tab.key, at.module?.label, at.view?.label], [tab.key, module.label, view.label], view.href);
  }
  for (const m of MORE) assert.equal(whereIs(m.href).view?.label, "More pages", m.href);
});

test("an app is known by each of its names, and WonderApps itself is the Shared tab", () => {
  for (const id of ["works", "wonderjobs", "wonderworks"]) assert.equal(appTab(id)?.name, "WonderWorks");
  for (const id of ["hub", "wonderapps", "", undefined, ["works"], "constructor"]) assert.equal(appTab(id), null);
  assert.equal(whereIs("/dashboard/tickets", "hub").tab, SHARED);
  assert.equal(TABS.length, 7);
});

test("an app has only the modules it uses", () => {
  const has = (slug: string) => APP_TABS.find((t) => t.slug === slug)!.modules.flatMap((m) => m.views.map((v) => `${m.label}: ${v.label}`));
  assert.ok(has("wonderworks").includes("Settings: Careers"));
  assert.ok(!has("wonderhome").includes("Settings: Careers"));
  assert.ok(!has("wonderid").some((x) => x.startsWith("Marketing")));
  assert.ok(!has("waysofwise").includes("Plan: Build progress"));
});

test("a page without a line in the menu keeps its tab open", () => {
  const at = (p: string, app?: string) => { const w = whereIs(p, app); return [w.tab.name, w.module?.label, w.view?.label]; };
  assert.deepEqual(at("/dashboard/tickets/ARK-11"), ["WonderArk", "Tickets", "List"]);
  assert.deepEqual(at("/dashboard/tickets/HUB-11"), ["Shared", "Tickets", "List"]);
  assert.deepEqual(at("/dashboard/tickets/changes/7"), ["Shared", "Releases", "Change requests"]);
  assert.deepEqual(at("/dashboard/tickets/changes", "home"), ["WonderHome", "Releases", "Releases"]);
  assert.deepEqual(at("/dashboard/marketing/activities", "wonderworks"), ["WonderWorks", "Marketing", "Now"]);
  assert.deepEqual(at("/dashboard/marketing/members", "wonderworks"), ["WonderWorks", "Marketing", "Results"]);
  assert.deepEqual(at("/dashboard/plans/documents/x"), ["Shared", "Plans", "Documents"]);
  assert.deepEqual(at("/dashboard/careers"), ["WonderWorks", "Settings", "Careers"]);
  assert.deepEqual(at("/dashboard/marketing", "wonderid"), ["WonderID", undefined, undefined]);
});
