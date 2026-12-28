import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { Client } from "pg";

/**
 * docs/dashboard/leave-out-own-accounts.sql, which every app runs in its own database, on a throwaway one.
 * Rows ending in 1x belong to a test business, rows ending in 2x to a real one.
 */

const script = readFileSync("docs/dashboard/leave-out-own-accounts.sql", "utf8");
const uid = (n: number) => `00000000-0000-0000-0000-0000000000${n}`;
const TABLES = ["core.businesses", "core.parties", "app.products", "app.workspaces", "app.prospects", "app.loose", "app.notes", "app.left_ring", "app.right_ring", "app.sources", "app.households", "app.sessions", "app.messages", "app.after_ring", "app.payments"];

let stop: (() => Promise<void>) | undefined;
let db: Client;

/** What an app's own <slug>-readonly.sql does, next to a rule of the app that the dashboard's role may not run. */
async function readonlyRole() {
  for (const t of TABLES) {
    await db.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY; GRANT SELECT ON ${t} TO wonderapps_dashboard;
      DROP POLICY IF EXISTS app_rule ON ${t}; CREATE POLICY app_rule ON ${t} FOR SELECT USING (core.app_only());
      DROP POLICY IF EXISTS wonderapps_dashboard_read ON ${t};
      CREATE POLICY wonderapps_dashboard_read ON ${t} FOR SELECT TO wonderapps_dashboard USING (true)`);
  }
}

/** The rows the dashboard sees, by the end of their id, and the tables that still need a decision. */
async function seen() {
  await db.query("SET ROLE wonderapps_dashboard");
  const rows: Record<string, string> = {};
  for (const t of TABLES) {
    const r = await db.query(`SELECT coalesce(string_agg(right(id::text, 2), ',' ORDER BY id), '') AS ids FROM ${t}`);
    rows[t.split(".")[1]] = r.rows[0].ids;
  }
  const check = await db.query("SELECT table_name FROM wonderapps_dashboard.left_out_check ORDER BY 1");
  await db.query("RESET ROLE");
  return { rows, check: check.rows.map((r) => r.table_name as string) };
}

before(async () => {
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  const started = await startTestDb();
  stop = started.stop;
  const admin = new Client({ connectionString: started.dbUrl });
  await admin.connect();
  await admin.query("CREATE DATABASE one_app");
  await admin.end();
  db = new Client({ connectionString: started.dbUrl.replace(/\/postgres$/, "/one_app") });
  await db.connect();
  await db.query(`
    DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wonderapps_dashboard') THEN CREATE ROLE wonderapps_dashboard; END IF; END $$;
    CREATE SCHEMA app; CREATE SCHEMA core; CREATE SCHEMA wonderapps_dashboard;
    GRANT USAGE ON SCHEMA app, core TO wonderapps_dashboard;
    CREATE FUNCTION core.app_only() RETURNS boolean LANGUAGE sql AS 'SELECT true';
    REVOKE ALL ON FUNCTION core.app_only() FROM PUBLIC;
    CREATE TABLE core.businesses (id uuid PRIMARY KEY);
    CREATE TABLE core.parties (id uuid PRIMARY KEY, business_id uuid NOT NULL);
    CREATE TABLE app.products (id uuid PRIMARY KEY, business_id uuid NOT NULL);
    CREATE TABLE app.workspaces (id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES app.products);
    CREATE TABLE app.prospects (id uuid, party_id uuid REFERENCES core.parties, workspace_id uuid NOT NULL REFERENCES app.workspaces);
    CREATE TABLE app.loose (id uuid, party_id uuid REFERENCES core.parties);
    CREATE TABLE app.notes (id uuid, created_by uuid, workspace_id uuid REFERENCES app.workspaces);
    CREATE TABLE app.left_ring (id uuid PRIMARY KEY, right_id uuid, product_id uuid REFERENCES app.products);
    CREATE TABLE app.right_ring (id uuid PRIMARY KEY, left_id uuid REFERENCES app.left_ring);
    ALTER TABLE app.left_ring ADD FOREIGN KEY (right_id) REFERENCES app.right_ring;
    CREATE TABLE app.sources (id uuid);
    INSERT INTO core.businesses VALUES ('${uid(10)}'), ('${uid(20)}');
    INSERT INTO core.parties VALUES ('${uid(11)}', '${uid(10)}'), ('${uid(21)}', '${uid(20)}');
    INSERT INTO app.products VALUES ('${uid(12)}', '${uid(10)}'), ('${uid(22)}', '${uid(20)}');
    INSERT INTO app.workspaces VALUES ('${uid(13)}', '${uid(12)}'), ('${uid(23)}', '${uid(22)}');
    INSERT INTO app.prospects VALUES ('${uid(14)}', NULL, '${uid(13)}'), ('${uid(15)}', '${uid(11)}', '${uid(13)}'),
      ('${uid(24)}', NULL, '${uid(23)}'), ('${uid(25)}', '${uid(21)}', '${uid(23)}');
    INSERT INTO app.loose VALUES ('${uid(16)}', '${uid(11)}'), ('${uid(26)}', '${uid(21)}'), ('${uid(90)}', NULL);
    INSERT INTO app.notes VALUES ('${uid(17)}', NULL, '${uid(13)}'), ('${uid(18)}', '${uid(99)}', '${uid(23)}'), ('${uid(27)}', NULL, '${uid(23)}');
    INSERT INTO app.left_ring VALUES ('${uid(31)}', NULL, '${uid(12)}'), ('${uid(32)}', NULL, '${uid(22)}');
    INSERT INTO app.right_ring VALUES ('${uid(41)}', '${uid(31)}'), ('${uid(42)}', '${uid(32)}');
    INSERT INTO app.sources VALUES ('${uid(50)}');
    -- A real household (28) that one of our people (99) set up and used.
    CREATE TABLE app.households (id uuid PRIMARY KEY, created_by uuid);
    CREATE TABLE app.sessions (id uuid PRIMARY KEY, household_id uuid NOT NULL, profile_id uuid, source_id uuid);
    CREATE TABLE app.messages (id uuid, household_id uuid NOT NULL, session_id uuid REFERENCES app.sessions);
    INSERT INTO app.households VALUES ('${uid(28)}', '${uid(99)}');
    INSERT INTO app.sessions VALUES ('${uid(51)}', '${uid(28)}', '${uid(99)}'), ('${uid(61)}', '${uid(28)}', '${uid(77)}');
    INSERT INTO app.messages VALUES ('${uid(52)}', '${uid(28)}', '${uid(51)}'), ('${uid(62)}', '${uid(28)}', '${uid(61)}'), ('${uid(63)}', '${uid(28)}', NULL);
    -- Named before the ring it hangs from, and linked to a table without an owner as well.
    ALTER TABLE app.sources ADD PRIMARY KEY (id);
    CREATE TABLE app.after_ring (id uuid, source_id uuid REFERENCES app.sources, right_id uuid REFERENCES app.right_ring, creator_id uuid);
    INSERT INTO app.after_ring VALUES ('${uid(43)}', '${uid(50)}', '${uid(41)}', '${uid(77)}'), ('${uid(44)}', '${uid(50)}', '${uid(42)}', '${uid(77)}');
    CREATE TABLE app.payments (id uuid, creator_id uuid NOT NULL, payer_creator_id uuid);
    INSERT INTO app.payments VALUES ('${uid(53)}', '${uid(77)}', '${uid(99)}'), ('${uid(64)}', '${uid(77)}', '${uid(78)}');
    CREATE VIEW wonderapps_dashboard.left_out AS SELECT * FROM (VALUES ('${uid(10)}', 'business'), ('${uid(99)}', 'staff')) v (id, kind);`);
  await readonlyRole();
});
after(async () => {
  await db?.end();
  await stop?.();
});

const EXPECTED = {
  rows: { businesses: "20", parties: "21", products: "22", workspaces: "23", prospects: "24,25", loose: "26", notes: "27", left_ring: "32", right_ring: "42", sources: "50", households: "28", sessions: "61", messages: "62,63", after_ring: "44", payments: "64" },
  check: ["app.loose", "app.sources"],
};

test("rows of a left-out business are hidden through every link, whatever the order of the tables", async () => {
  await db.query(script);
  // prospects has two parents: the optional one is ready first, and must not decide alone.
  // messages names its household, but its session says whose it is. The household itself stays.
  assert.deepEqual(await seen(), EXPECTED);
});

test("running it again, or the app's own role script again, changes nothing", async () => {
  await db.query(script);
  assert.deepEqual(await seen(), EXPECTED);
  await readonlyRole();
  assert.deepEqual(await seen(), EXPECTED);
});

test("the rules read the ids through a function that only the dashboard may run, and never the view itself", async () => {
  await db.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_visitor') THEN CREATE ROLE app_visitor; END IF; END $$;
    ALTER DEFAULT PRIVILEGES IN SCHEMA wonderapps_dashboard GRANT EXECUTE ON FUNCTIONS TO app_visitor;
    DROP FUNCTION wonderapps_dashboard.left_out_ids() CASCADE`);
  await db.query(script);
  assert.deepEqual(await seen(), EXPECTED);
  // Naming the view would plan its whole query again at every table and link.
  const r = await db.query(`SELECT
    (SELECT count(*)::int FROM pg_policies WHERE policyname = 'wonderapps_dashboard_left_out' AND qual ~ 'left_out o') AS by_view,
    (SELECT count(*)::int FROM pg_policies WHERE policyname = 'wonderapps_dashboard_left_out' AND qual ~ 'left_out_ids') > 0 AS by_function,
    has_function_privilege('app_visitor', 'wonderapps_dashboard.left_out_ids()', 'EXECUTE') AS visitor,
    has_function_privilege('wonderapps_dashboard', 'wonderapps_dashboard.left_out_ids()', 'EXECUTE') AS dashboard,
    has_column_privilege('wonderapps_dashboard', 'wonderapps_dashboard.left_out', 'kind', 'SELECT') AS kind`);
  assert.deepEqual(r.rows[0], { by_view: 0, by_function: true, visitor: false, dashboard: true, kind: false });
});

test("a link that had to be cut because it closes a circle is named", async () => {
  const cut = await db.query("SELECT table_name, link FROM wonderapps_dashboard.left_out_skipped");
  assert.deepEqual(cut.rows, [{ table_name: "app.left_ring", link: "right_id" }]);
});

test("it takes over from version 1, which wrote its rule into the read policy", async () => {
  await db.query(`DROP POLICY wonderapps_dashboard_left_out ON app.prospects;
    ALTER POLICY wonderapps_dashboard_read ON app.prospects USING (party_id IS NULL OR party_id IN (SELECT id FROM core.parties))`);
  await db.query(script);
  assert.deepEqual(await seen(), EXPECTED);
});

test("a row without an owner is hidden and its table listed, until someone decides", async () => {
  await db.query("INSERT INTO wonderapps_dashboard.left_out_marks VALUES ('app.loose', 'hidden is fine'), ('app.sources', 'no accounts')");
  await db.query(script);
  assert.deepEqual(await seen(), { rows: EXPECTED.rows, check: [] });
  await db.query("UPDATE wonderapps_dashboard.left_out_marks SET mark = 'empty is nobody' WHERE table_name = 'app.loose'");
  await db.query(script);
  assert.deepEqual(await seen(), { rows: { ...EXPECTED.rows, loose: "26,90" }, check: [] });
});

test("if the dashboard could no longer read a table, nothing is changed and the table is named", async () => {
  const before = await seen();
  await db.query(`CREATE TABLE app.broken (id uuid, business_id uuid); ALTER TABLE app.broken ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON app.broken TO wonderapps_dashboard;
    CREATE POLICY wonderapps_dashboard_read ON app.broken FOR SELECT TO wonderapps_dashboard USING (true);
    CREATE POLICY own_rule ON app.broken AS RESTRICTIVE FOR SELECT USING (core.app_only())`);
  await assert.rejects(db.query(script), /could not read app\.broken: permission denied for function app_only/);
  assert.equal((await db.query("SELECT current_user AS me")).rows[0].me, "postgres");
  await db.query("DROP TABLE app.broken");
  assert.deepEqual(await seen(), before);
  await db.query(script);
});

test("it stops when the app's own view reads the function this file makes, before the two can call each other", async () => {
  const before = await seen();
  const { rows } = await db.query("SELECT pg_get_viewdef('wonderapps_dashboard.left_out'::regclass) AS body");
  await db.query(`CREATE VIEW wonderapps_dashboard.between AS SELECT id FROM wonderapps_dashboard.left_out_ids() id;
    CREATE OR REPLACE VIEW wonderapps_dashboard.left_out AS SELECT id, 'any'::text AS kind FROM wonderapps_dashboard.between`);
  await assert.rejects(db.query(script), /left_out reads left_out_ids\(\)/);
  await db.query(`CREATE OR REPLACE VIEW wonderapps_dashboard.left_out AS ${rows[0].body}; DROP VIEW wonderapps_dashboard.between`);
  await db.query(script);
  assert.deepEqual(await seen(), before);
});

test("an owner that is not a superuser can run it, and doesn't keep the dashboard's role", async () => {
  await db.query(`CREATE ROLE app_owner CREATEROLE; CREATE SCHEMA mine; GRANT ALL ON SCHEMA mine TO app_owner`);
  await db.query("GRANT wonderapps_dashboard TO app_owner WITH ADMIN TRUE, SET FALSE, INHERIT FALSE");
  await db.query(`ALTER SCHEMA wonderapps_dashboard OWNER TO app_owner; ALTER SCHEMA app OWNER TO app_owner; ALTER SCHEMA core OWNER TO app_owner;
    ALTER VIEW wonderapps_dashboard.left_out OWNER TO app_owner; ALTER VIEW wonderapps_dashboard.left_out_check OWNER TO app_owner;
    ALTER FUNCTION wonderapps_dashboard.left_out_unlinked() OWNER TO app_owner; ALTER FUNCTION wonderapps_dashboard.left_out_ids() OWNER TO app_owner;
    ALTER TABLE wonderapps_dashboard.left_out_marks OWNER TO app_owner; ALTER TABLE wonderapps_dashboard.left_out_links OWNER TO app_owner;
    ALTER TABLE wonderapps_dashboard.left_out_skipped OWNER TO app_owner; GRANT TEMPORARY ON DATABASE one_app TO app_owner`);
  for (const t of TABLES) await db.query(`ALTER TABLE ${t} OWNER TO app_owner`);
  await db.query("SET ROLE app_owner");
  await db.query(script);
  assert.equal((await db.query("SELECT current_user AS me")).rows[0].me, "app_owner");
  assert.equal((await db.query("SELECT pg_has_role('app_owner', 'wonderapps_dashboard', 'SET') AS can")).rows[0].can, false);
  await db.query("RESET ROLE");
  assert.deepEqual((await seen()).rows, { ...EXPECTED.rows, loose: "26,90" });
});
