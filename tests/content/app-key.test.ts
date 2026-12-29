import assert from "node:assert/strict";
import { test } from "node:test";
import { appKey, currentName, setting, storedKey } from "../../src/lib/app-key";
import { apps } from "../../src/lib/dashboard/registry";
import { APP_TABS } from "../../src/lib/dashboard/menu";
import { scrub } from "../../src/lib/scrub";
import { REPOS } from "../../src/lib/releases/oidc";

test("rows saved under the old key are read as WonderWorks, and new ones join them", () => {
  assert.equal(appKey("wonderjobs"), "wonderworks");
  assert.equal(storedKey("wonderworks"), "wonderjobs");
  for (const s of ["wonderhome", "wonderid", "waysofwise"]) assert.equal(appKey(storedKey(s)), s);
});

test("the old name is never an app's name, slug or menu address", () => {
  assert.doesNotMatch(JSON.stringify(apps.map((a) => [a.slug, a.metrics.map((m) => [m.label, m.hint])])), /wonder ?jobs/i);
  assert.doesNotMatch(JSON.stringify(APP_TABS.map((t) => [t.slug, t.name, t.modules])), /wonder ?jobs/i);
});

test("text from the app's own files gets the present name; code in it is left alone", () => {
  assert.equal(scrub("the WonderJobs helper"), "the WonderWorks helper");
  assert.equal(currentName("Wonder Jobs AI uses WonderJobsAIProvider"), "WonderWorks AI uses WonderJobsAIProvider");
});

test("a setting saved under its old name still works, and the new name wins", () => {
  delete process.env.WONDERWORKS_TEST;
  process.env.WONDERJOBS_TEST = "old";
  assert.equal(setting("WONDERWORKS_TEST"), "old");
  process.env.WONDERWORKS_TEST = "new";
  assert.equal(setting("WONDERWORKS_TEST"), "new");
});

test("releases are accepted from the repository under either name", () => {
  assert.equal(REPOS["wonder-jobs"], "works");
  assert.equal(REPOS["wonder-works"], "works");
});
