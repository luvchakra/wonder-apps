import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { AppDashboard, AppSnapshot } from "../../src/lib/dashboard/types";

/** One slow product must never cost the others their numbers: on 2026-12-29 a whole reading was lost that way. */

let stop: (() => Promise<void>) | undefined;
before(async () => {
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  const db = await startTestDb();
  stop = db.stop;
  process.env.WONDERAPPS_SUPABASE_URL = db.url;
  process.env.PROGRESS_WRITE_KEY = db.writeKey;
});
after(async () => {
  await stop?.();
});

const read = (users: number) => (app: Pick<AppDashboard, "slug">): Promise<AppSnapshot> =>
  Promise.resolve({ slug: app.slug, status: "ok", fetchedAt: new Date().toISOString(), results: { users: { id: "users", kind: "stat", value: users, prev: null } } });

test("each product is stored when it has been read; a slow one keeps its last numbers", async () => {
  const { collectAndStore, readStored } = await import("../../src/lib/dashboard/store");
  assert.equal((await collectAndStore(["7d", "30d"], { collect: read(1) })).ok, true);

  let fastWereStored = false;
  const slow = async (app: AppDashboard) => {
    if (app.slug !== "wonderhome") return read(2)(app);
    // While this one is still being read, the others are already in the database.
    for (let i = 0; i < 40 && !fastWereStored; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const v = (await readStored()).periods["30d"]?.snaps.wonderark?.results.users;
      fastWereStored = v?.kind === "stat" && v.value === 2;
    }
    return new Promise<AppSnapshot>(() => {});
  };
  const r = await collectAndStore(["7d", "30d"], { collect: slow, budgetMs: 3000 });
  assert.equal(fastWereStored, true);
  assert.equal(r.ok, true);
  assert.equal(r.products.find((p) => p.slug === "wonderhome")?.status, "unreachable");
  assert.equal(r.products.filter((p) => p.status === "ok").length, r.products.length - 1);

  const { snaps } = (await readStored()).periods["30d"]!;
  assert.deepEqual([snaps.wonderark.results.users, snaps.wonderark.failed], [{ id: "users", kind: "stat", value: 2, prev: null }, undefined]);
  assert.deepEqual([snaps.wonderhome.status, snaps.wonderhome.results.users], ["ok", { id: "users", kind: "stat", value: 1, prev: null }]);
  assert.equal(snaps.wonderhome.failed?.note, "Reading it took too long.");
});
