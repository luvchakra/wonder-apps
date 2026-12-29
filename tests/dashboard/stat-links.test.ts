import assert from "node:assert/strict";
import { test } from "node:test";
import { whereIs } from "../../src/lib/dashboard/menu";
import { apps } from "../../src/lib/dashboard/registry";
import { statHref } from "../../src/lib/dashboard/stat-links";

test("numbers of people open the Users list with the same filter, the others their own details", () => {
  assert.equal(statHref("wonderworks", "total-accounts", "30d"), "/dashboard/users?app=works");
  assert.equal(statHref("wonderworks", "new-accounts", "30d"), "/dashboard/users?app=works&show=new&range=30d");
  assert.equal(statHref("wonderworks", "wau", "30d"), "/dashboard/users?app=works&show=week&range=30d");
  assert.equal(statHref("wonderhome", "mau", "7d"), "/dashboard/users?app=home&show=active&range=7d");
  assert.equal(statHref("wonderworks", "applications-submitted", "30d"), "/dashboard/wonderworks/applications-submitted?range=30d");
  // Businesses and tenants aren't people.
  assert.equal(statHref("wonderark", "new-businesses", "7d"), "/dashboard/wonderark/new-businesses?range=7d");
  assert.equal(statHref("wonderid", "total-tenants", "7d"), "/dashboard/wonderid/total-tenants?range=7d");
  assert.equal(statHref("wonderapps", "visits", "7d"), "/dashboard/wonderapps/visits?range=7d");
});

test("every number's page is inside its app's tab", () => {
  for (const a of apps) for (const m of a.metrics) if (m.kind === "stat") assert.equal(whereIs(`/dashboard/${a.slug}/${m.id}`).tab.key, a.slug === "wonderapps" ? "shared" : a.slug, `${a.slug}/${m.id}`);
});
