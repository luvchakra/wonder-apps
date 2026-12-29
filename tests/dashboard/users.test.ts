import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client } from "pg";
import { inOrder, PAGE_SIZE, toUser, unnamed, usersRequest } from "../../src/lib/dashboard/users-list";

let stop: (() => Promise<void>) | undefined;

/** Two apps read the same throwaway database, so everyone is there twice; the others are not connected. */
before(async () => {
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  const db = await startTestDb();
  stop = db.stop;
  const c = new Client({ connectionString: db.dbUrl });
  await c.connect();
  await c.query(`
    CREATE SCHEMA IF NOT EXISTS wonderapps_dashboard;
    CREATE VIEW wonderapps_dashboard.users_list AS
    SELECT 'u' || lpad(n::text, 3, '0') AS id, CASE WHEN n = 7 THEN NULL ELSE 'Person ' || lpad(n::text, 3, '0') END AS name, 'p' || n || '@example.com' AS email,
      CASE WHEN n % 10 = 0 THEN NULL ELSE timestamptz '2026-12-01 00:00Z' + (n % 5) * interval '1 day' END AS joined_at, NULL::timestamptz AS last_seen_at,
      'Google'::text AS sign_in_method, NULL::text AS source, 'Free'::text AS plan, 'Active'::text AS status, jsonb_build_object('City', CASE WHEN n = 3 THEN 'Pune' ELSE 'Delhi' END, 'Projects', n, 'Reset token', 'x') AS details
    FROM generate_series(1, 60) n`);
  await c.end();
  process.env.WONDERHOME_DATABASE_URL = db.dbUrl;
  process.env.WAYSOFWISE_DATABASE_URL = db.dbUrl;
});
after(async () => stop?.());

const all = async (app: string | null, sort: "joined" | "seen" | "name") => {
  const { readUsers } = await import("../../src/lib/dashboard/users");
  const seen: string[] = [];
  for (let page = 1; ; page++) {
    const r = await readUsers({ app, sort, page, q: "" });
    seen.push(...r.users.map((u) => `${u.app} ${u.id}`));
    if (r.users.length < PAGE_SIZE) return { seen, total: r.total };
  }
};

test("the pages hold everyone once, in every order, for one app and for all of them", async () => {
  for (const sort of ["joined", "seen", "name"] as const)
    for (const [app, n] of [["wonderhome", 60], [null, 120]] as const) {
      const { seen, total } = await all(app, sort);
      assert.deepEqual([seen.length, new Set(seen).size, total], [n, n, n], `${app} ${sort}`);
    }
});

test("search looks at names, addresses and details, and its words are never part of the query", async () => {
  const { readUsers } = await import("../../src/lib/dashboard/users");
  const find = async (q: string) => (await readUsers({ app: "wonderhome", sort: "joined", page: 1, q })).total;
  assert.deepEqual([await find("PERSON 003"), await find("p12@"), await find("pune"), await find("%"), await find("' OR 1=1 --")], [1, 1, 1, 0, 0]);
});

test("an app that can't be read says so and never counts as zero", async () => {
  const { readUsers } = await import("../../src/lib/dashboard/users");
  const r = await readUsers({ app: null, sort: "joined", page: 1, q: "" });
  assert.equal(r.apps.length, 6);
  assert.deepEqual(r.apps.find((a) => a.app === "wonderark"), { app: "wonderark", total: null, problem: "Not connected" });
});

test("a row keeps plain details only, and nothing that opens an account", () => {
  const u = toUser("x", { id: 5, name: " ", email: "a@example.com", joined_at: "2026-12-01T00:00:00+00:00", last_seen_at: "nonsense", details: { City: "Pune", Confirmed: false, Empty: null, "Reset token": "x", password_hash: "x", "IP address": "x", "API key": "x", Tips: 2, Deep: { a: 1 } } });
  assert.deepEqual([u.id, u.name, u.joined, u.seen], ["5", null, "2026-12-01T00:00:00.000Z", null]);
  assert.deepEqual(u.details.map((d) => d.label), ["City", "Confirmed", "Tips"]);
  assert.deepEqual(inOrder([{ ...u, id: "b", joined: null }, { ...u, id: "a" }], "joined").map((x) => x.id), ["a", "b"]);
});

test("an account whose name and address the app holds back says why", () => {
  assert.equal(unnamed({ signIn: "Google" }), "Hidden, joined with Google");
  assert.deepEqual([unnamed({ signIn: "Email link" }), unnamed({ signIn: null })], ["No name", "No name"]);
});

test("a request outside the limits is refused", () => {
  const ok = { app: null, sort: "joined", page: 1, q: "" };
  assert.ok(usersRequest.safeParse(ok).success);
  for (const bad of [{ sort: "id; drop" }, { page: 0 }, { page: 1.5 }, { q: "x".repeat(121) }, { app: 3 }, { show: "staff" }, { range: "1y" }]) assert.ok(!usersRequest.safeParse({ ...ok, ...bad }).success);
});

test("only those who joined in the chosen days, or were seen in the last 30, are listed and counted", async () => {
  const { readUsers } = await import("../../src/lib/dashboard/users");
  const c = new Client({ connectionString: process.env.WONDERHOME_DATABASE_URL });
  await c.connect();
  // One joined today, one 6 and one 7 days ago (the last 7 days start 6 days back), and one was seen 40 days ago.
  await c.query(`CREATE OR REPLACE VIEW wonderapps_dashboard.users_list AS
    SELECT id, name, email, joined, seen, 'Google'::text AS sign_in_method, NULL::text AS source, 'Free'::text AS plan, 'Active'::text AS status, '{}'::jsonb AS details
    FROM (VALUES ('a', 'A'::text, 'a@example.com'::text, now(), now()), ('b', 'B', 'b@example.com', now() - interval '6 days', now() - interval '3 days'),
      ('c', 'C', 'c@example.com', now() - interval '7 days', now() - interval '40 days'), ('d', 'D', 'd@example.com', NULL, NULL)) v (id, name, email, joined, seen)`.replace("joined, seen, 'Google'", "joined AS joined_at, seen AS last_seen_at, 'Google'"));
  await c.end();
  const ids = async (show: "all" | "new" | "active", range: "7d" | "30d") => {
    const r = await readUsers({ app: "wonderhome", sort: "name", page: 1, q: "", show, range });
    assert.equal(r.total, r.users.length);
    return r.users.map((u) => u.id).join("");
  };
  assert.deepEqual([await ids("all", "7d"), await ids("new", "7d"), await ids("new", "30d"), await ids("active", "7d")], ["abcd", "ab", "abc", "ab"]);
});
