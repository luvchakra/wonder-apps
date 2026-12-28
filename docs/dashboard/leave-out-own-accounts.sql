-- Keeps our own and test accounts out of every number on the founder dashboard. Version 4.
--
-- One file for every app. Run it in the app's database as the owner (the `postgres` role), AFTER:
--   1. docs/dashboard/<app>-readonly.sql, which makes the read-only role and its policies, and
--   2. the app's own migration that makes the view `wonderapps_dashboard.left_out` (guide: README, Test accounts):
--        id    text  the id of a person, member, household, business or tenant that must never be counted
--        kind  text  what it is, for people reading it
--      The rule for who is in it lives in the app. No address is ever in the view, in this file or in any repository.
--
-- How: each table the dashboard's role can read gets a second, RESTRICTIVE policy for that role alone,
-- `wonderapps_dashboard_left_out`. It hides every row that belongs to someone in left_out, so no query has to remember
-- it. No other role is touched. At the end every table is read once as that role; if one can't be read in 8 seconds, the whole step is
-- undone and the error names the table. Safe to run again; run it again when the role can read a new table.
--
-- Whose row it is:
--   * a household, business, tenant, creator, member or profile: left_out decides, and nothing else. A real household stays
--     when one of our people set it up;
--   * any other row is hidden when ANY person, account or linked row it names is left out. So what our people did inside a
--     real household is hidden, with everything that hangs from it;
--   * a row that names no account, or, where the table has no account column, nobody at all, can't be judged. It is hidden
--     too, and its table is listed.
-- Tables that link to each other in a circle: one link has to be left out. The last lines of the output name it ("note").
--
-- Afterwards `SELECT * FROM wonderapps_dashboard.left_out_check;` lists what still needs a decision. Empty = done; until
-- then the portal says "Includes test accounts" for this app. Three decisions can be written down, then run this again:
--   INSERT INTO wonderapps_dashboard.left_out_marks VALUES ('<schema>.<table>', 'no accounts');   -- nobody's data in it
--   INSERT INTO wonderapps_dashboard.left_out_marks VALUES ('<schema>.<table>', 'empty is nobody'); -- show rows without a link
--   INSERT INTO wonderapps_dashboard.left_out_marks VALUES ('<schema>.<table>', 'hidden is fine');  -- keep hiding them, stop listing
-- A policy depends on the columns it names: to drop such a column, drop the policy first and run this again afterwards.

DO $$
BEGIN
  IF to_regclass('wonderapps_dashboard.left_out') IS NULL THEN
    RAISE EXCEPTION 'Make the view wonderapps_dashboard.left_out (id text, kind text) first';
  END IF;
  -- This file makes left_out_ids() from the view. A view that reads that function would make the two call each other without end.
  IF EXISTS (
    WITH RECURSIVE uses AS (
      SELECT 'wonderapps_dashboard.left_out'::regclass::oid AS view
      UNION
      SELECT d.refobjid FROM uses u JOIN pg_rewrite w ON w.ev_class = u.view
      JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = w.oid AND d.refclassid = 'pg_class'::regclass)
    SELECT 1 FROM uses u JOIN pg_rewrite w ON w.ev_class = u.view
    JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = w.oid AND d.refclassid = 'pg_proc'::regclass
    WHERE d.refobjid = to_regprocedure('wonderapps_dashboard.left_out_ids()')) THEN
    RAISE EXCEPTION 'The view wonderapps_dashboard.left_out reads left_out_ids(), a function this file makes from that view. Put the query itself back in the view, drop your function and run this again. Nothing was changed.';
  END IF;
  IF EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out WHERE id IS NULL) THEN
    RAISE EXCEPTION 'wonderapps_dashboard.left_out has a row without an id: every number would become zero';
  END IF;
END $$;

REVOKE ALL ON wonderapps_dashboard.left_out FROM PUBLIC;
GRANT USAGE ON SCHEMA wonderapps_dashboard TO wonderapps_dashboard;
GRANT SELECT (id) ON wonderapps_dashboard.left_out TO wonderapps_dashboard;

-- The same ids behind a function. A policy that names the view makes Postgres plan the view's whole query again at every
-- table and link, over a hundred times in one dashboard query. It takes no input and gives ids only, as the view does.
CREATE OR REPLACE FUNCTION wonderapps_dashboard.left_out_ids() RETURNS SETOF text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp ROWS 100 AS $$
BEGIN
  RETURN QUERY SELECT o.id::text FROM wonderapps_dashboard.left_out o;
END $$;
REVOKE ALL ON FUNCTION wonderapps_dashboard.left_out_ids() FROM PUBLIC;
DO $$
DECLARE r record;
BEGIN
  -- Some hosts give the app's own roles a right to every new function. Nobody but the dashboard needs this one.
  FOR r IN
    SELECT DISTINCT g.rolname FROM pg_proc f, aclexplode(f.proacl) x JOIN pg_roles g ON g.oid = x.grantee
    WHERE f.oid = 'wonderapps_dashboard.left_out_ids()'::regprocedure AND x.grantee <> f.proowner
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION wonderapps_dashboard.left_out_ids() FROM %I', r.rolname);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION wonderapps_dashboard.left_out_ids() TO wonderapps_dashboard;

-- Compiling such short queries takes longer than running them, and with too little memory a list of ids is read again for
-- every row. Both hold for the dashboard's role alone, from its next connection.
ALTER ROLE wonderapps_dashboard SET jit = off;
ALTER ROLE wonderapps_dashboard SET work_mem = '32MB';

CREATE TABLE IF NOT EXISTS wonderapps_dashboard.left_out_marks (
  table_name text PRIMARY KEY,
  mark       text NOT NULL
);
ALTER TABLE wonderapps_dashboard.left_out_marks DROP CONSTRAINT IF EXISTS left_out_marks_mark_check;
ALTER TABLE wonderapps_dashboard.left_out_marks ADD CONSTRAINT left_out_marks_mark_check
  CHECK (mark IN ('no accounts', 'empty is nobody', 'hidden is fine'));
-- What this file worked out: the columns that say whose row it is, for tables where all of them may be empty.
CREATE TABLE IF NOT EXISTS wonderapps_dashboard.left_out_links (
  table_name text PRIMARY KEY,
  links      text[] NOT NULL
);
-- Links in a circle that could not be followed.
CREATE TABLE IF NOT EXISTS wonderapps_dashboard.left_out_skipped (
  table_name text NOT NULL,
  link       text NOT NULL,
  PRIMARY KEY (table_name, link)
);
REVOKE ALL ON wonderapps_dashboard.left_out_marks, wonderapps_dashboard.left_out_links, wonderapps_dashboard.left_out_skipped FROM PUBLIC;

DO $$
DECLARE
  -- Columns that settle whose row it is. An id is unique across tables, so one list of ids serves them all.
  accounts constant text[] := ARRAY['household_id', 'business_id', 'tenant_id', 'creator_id'];
  people constant text[] := ARRAY[
    'profile_id', 'actor_profile_id', 'user_id', 'actor_id', 'created_by_creator_id',
    'payer_creator_id', 'licensee_creator_id', 'created_by', 'uploaded_by', 'requested_by', 'author_id',
    'member_id', 'recipient_member_id', 'created_by_member_id', 'decided_by_member_id', 'approver_member_id'];
  -- The people and customers themselves.
  roots constant text[] := ARRAY['profiles', 'households', 'household_members', 'businesses', 'tenants', 'creators'];
  -- Lists of staff and demo accounts that the queries use to leave rows out themselves.
  lists constant text[] := ARRAY['platform_admins', 'demo_seed_batches'];
  one constant text := '(%1$I IS NULL OR %1$I::text NOT IN (SELECT wonderapps_dashboard.left_out_ids()))';
  self constant text[] := ARRAY['id', 'profile_id', 'user_id'];
  todo oid[];
  ruled oid[] := '{}';
  t record;
  f record;
  own text[];
  rules text[];
  root boolean;
  started timestamptz;
  has_account boolean;
  me constant text := current_setting('role');
  lent boolean := false;
BEGIN
  PERFORM set_config('jit', 'off', true), set_config('work_mem', '32MB', true);
  TRUNCATE wonderapps_dashboard.left_out_links, wonderapps_dashboard.left_out_skipped;

  -- Version 1 wrote its rule and its marks into the read policy itself.
  FOR t IN
    SELECT n.nspname AS s, c.relname AS r, obj_description(p.oid, 'pg_policy') AS said, pg_get_expr(p.polqual, p.polrelid) AS qual
    FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.polname = 'wonderapps_dashboard_read'
  LOOP
    IF (t.said = 'no accounts here' AND t.r <> 'platform_tenants') OR t.r = ANY (lists) THEN
      INSERT INTO wonderapps_dashboard.left_out_marks VALUES (format('%I.%I', t.s, t.r), 'no accounts') ON CONFLICT DO NOTHING;
    END IF;
    IF t.qual <> 'true' THEN
      EXECUTE format('ALTER POLICY wonderapps_dashboard_read ON %I.%I USING (true)', t.s, t.r);
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS wonderapps_dashboard_left_out ON %I.%I', t.s, t.r);
  END LOOP;

  -- Every link from one readable table to another, except from the people and customers themselves.
  DROP TABLE IF EXISTS pg_temp.left_out_graph;
  CREATE TEMP TABLE left_out_graph AS
  WITH readable AS (
    SELECT c.oid, c.relname
    FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.polname = 'wonderapps_dashboard_read'
      AND NOT EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out_marks m WHERE m.mark = 'no accounts' AND m.table_name = format('%I.%I', n.nspname, c.relname)))
  SELECT r.oid AS child, NULL::oid AS parent, NULL::text AS child_col, NULL::text AS parent_col FROM readable r
  UNION
  SELECT r.oid, k.confrelid, ca.attname::text, pa.attname::text
  FROM pg_constraint k
  JOIN readable r ON r.oid = k.conrelid AND NOT r.relname = ANY (roots)
  JOIN readable q ON q.oid = k.confrelid
  JOIN pg_attribute ca ON ca.attrelid = k.conrelid AND ca.attnum = k.conkey[1]
  JOIN pg_attribute pa ON pa.attrelid = k.confrelid AND pa.attnum = k.confkey[1]
  WHERE k.contype = 'f' AND k.confrelid <> k.conrelid AND cardinality(k.conkey) = 1;

  -- The tables an owner can be found for: they name one, or link to a table that does.
  WITH RECURSIVE found AS (
    SELECT DISTINCT g.child AS oid
    FROM pg_temp.left_out_graph g JOIN pg_class c ON c.oid = g.child
    JOIN pg_attribute a ON a.attrelid = g.child AND a.attnum > 0 AND NOT a.attisdropped
    WHERE a.attname = ANY (accounts || people) OR (a.attname = 'id' AND c.relname = ANY (roots))
    UNION
    SELECT g.child FROM pg_temp.left_out_graph g JOIN found o ON o.oid = g.parent)
  SELECT coalesce(array_agg(oid), '{}') INTO todo FROM found;

  -- One table at a time, always one with the fewest tables above it that still wait for their rule: none, unless tables
  -- link in a circle. So the order of names never decides which links count.
  WHILE cardinality(ruled) < cardinality(todo) LOOP
    WITH RECURSIVE above AS (
      SELECT g.child, g.parent FROM pg_temp.left_out_graph g
      WHERE g.child = ANY (todo) AND NOT g.child = ANY (ruled) AND g.parent = ANY (todo) AND NOT g.parent = ANY (ruled)
      UNION
      SELECT a.child, g.parent FROM above a JOIN pg_temp.left_out_graph g ON g.child = a.parent
      WHERE g.parent = ANY (todo) AND NOT g.parent = ANY (ruled))
    SELECT c.oid, n.nspname AS s, c.relname AS r, format('%I.%I', n.nspname, c.relname) AS full_name INTO t
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL (
      SELECT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attname = ANY (accounts)) AS account,
             EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
                       AND (a.attname = ANY (accounts || people) OR (a.attname = 'id' AND c.relname = ANY (roots))))
             OR EXISTS (SELECT 1 FROM pg_temp.left_out_graph g WHERE g.child = c.oid AND g.parent = ANY (ruled)) AS any_rule) h
    WHERE c.oid = ANY (todo) AND NOT c.oid = ANY (ruled) AND h.any_rule
    ORDER BY (SELECT count(*) FROM above a WHERE a.child = c.oid AND a.parent <> c.oid), h.account DESC, 2, 3
    LIMIT 1;

    root := t.r = ANY (roots);
    SELECT array_agg(a.attname::text ORDER BY a.attnum), coalesce(bool_or(a.attname = ANY (accounts)), false) INTO own, has_account
    FROM pg_attribute a
    WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
      AND (a.attname = ANY (accounts) OR CASE WHEN root THEN a.attname = ANY (self) ELSE a.attname = ANY (people) END);
    own := coalesce(own, '{}');
    SELECT coalesce(array_agg(format(one, x)), '{}') INTO rules FROM unnest(own) x;
    FOR f IN
      SELECT DISTINCT g.child_col AS child, g.parent_col AS parent, n.nspname AS ps, c.relname AS pr, g.parent = ANY (ruled) AS ready
      FROM pg_temp.left_out_graph g JOIN pg_class c ON c.oid = g.parent JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE g.child = t.oid AND g.parent = ANY (todo)
      ORDER BY 1, 3, 4
    LOOP
      IF NOT f.ready THEN
        INSERT INTO wonderapps_dashboard.left_out_skipped VALUES (t.full_name, f.child) ON CONFLICT DO NOTHING;
        CONTINUE;
      END IF;
      -- The role needs the parent's id, and nothing else of it, to follow the link.
      EXECUTE format('GRANT SELECT (%I) ON %I.%I TO wonderapps_dashboard', f.parent, f.ps, f.pr);
      rules := rules || format('(%1$I IS NULL OR %1$I IN (SELECT x.%2$I FROM %3$I.%4$I x))', f.child, f.parent, f.ps, f.pr);
      IF NOT f.child = ANY (own) THEN own := own || f.child; END IF;
    END LOOP;

    -- With an account column, only the account decides whether a row can be judged: an empty person is normal there.
    IF root THEN own := ARRAY['id'];
    ELSIF has_account THEN SELECT array_agg(x) INTO own FROM unnest(own) x WHERE x = ANY (accounts);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attname = ANY (own) AND a.attnotnull)
       AND NOT EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out_marks m WHERE m.table_name = t.full_name AND m.mark = 'empty is nobody') THEN
      rules := rules || (SELECT '(' || string_agg(format('%I IS NOT NULL', x), ' OR ') || ')' FROM unnest(own) x);
      INSERT INTO wonderapps_dashboard.left_out_links
      SELECT t.full_name, own WHERE NOT EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out_marks m WHERE m.table_name = t.full_name);
    END IF;

    EXECUTE format('CREATE POLICY wonderapps_dashboard_left_out ON %I.%I AS RESTRICTIVE FOR SELECT TO wonderapps_dashboard USING (%s)',
                   t.s, t.r, array_to_string(rules, ' AND '));
    ruled := ruled || t.oid;
  END LOOP;
  DROP TABLE pg_temp.left_out_graph;

  -- WonderWorks is read through views, and every one of them starts from this one.
  IF to_regclass('wonderapps_dashboard.accounts') IS NOT NULL AND to_regclass('wonderjobs.tenants') IS NOT NULL THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW wonderapps_dashboard.accounts AS
      SELECT t.id AS tenant_id, t.created_at
      FROM wonderjobs.tenants t
      WHERE t.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND NOT EXISTS (SELECT 1 FROM wonderapps_dashboard.excluded_accounts x WHERE x.tenant_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out o WHERE o.id = t.id)
    $view$;
  END IF;

  -- Fresh statistics, or the planner can choose a way that takes longer than the role is allowed.
  FOR t IN
    SELECT n.nspname AS s, c.relname AS r
    FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.polname = 'wonderapps_dashboard_read'
  LOOP
    EXECUTE format('ANALYZE %I.%I', t.s, t.r);
  END LOOP;

  -- Read every table and view once as the dashboard's role. If one can't be read, nothing of the above stays.
  BEGIN
    SET LOCAL ROLE wonderapps_dashboard;
  EXCEPTION WHEN insufficient_privilege THEN
    EXECUTE format('GRANT wonderapps_dashboard TO %I', current_user);
    lent := true;
    SET LOCAL ROLE wonderapps_dashboard;
  END;
  FOR t IN
    SELECT n.nspname AS s, c.relname AS r
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE (EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'wonderapps_dashboard_read')
           OR (n.nspname = 'wonderapps_dashboard' AND c.relkind IN ('v', 'm') AND c.relname <> 'left_out_check'))
      AND has_any_column_privilege('wonderapps_dashboard', c.oid, 'SELECT')
    ORDER BY 1, 2
  LOOP
    started := clock_timestamp();
    BEGIN
      EXECUTE format('SELECT count(*) FROM %I.%I', t.s, t.r);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'The dashboard could not read %.%: %. Nothing was changed.', t.s, t.r, SQLERRM;
    END;
    IF clock_timestamp() - started > interval '8 seconds' THEN
      RAISE EXCEPTION 'Reading %.% takes the dashboard more than 8 seconds, its limit. Nothing was changed.', t.s, t.r;
    END IF;
  END LOOP;
  PERFORM set_config('role', me, true);
  IF lent THEN EXECUTE format('REVOKE wonderapps_dashboard FROM %I', current_user); END IF;
END $$;

-- The tables that hold a row nobody can be found for. Names of tables only.
CREATE OR REPLACE FUNCTION wonderapps_dashboard.left_out_unlinked() RETURNS SETOF text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  l record;
  found_one boolean;
BEGIN
  FOR l IN SELECT k.table_name, k.links FROM wonderapps_dashboard.left_out_links k LOOP
    CONTINUE WHEN to_regclass(l.table_name) IS NULL;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %s)', to_regclass(l.table_name),
                   (SELECT string_agg(format('%I IS NULL', x), ' AND ') FROM unnest(l.links) x)) INTO found_one;
    IF found_one THEN RETURN NEXT l.table_name; END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION wonderapps_dashboard.left_out_unlinked() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wonderapps_dashboard.left_out_unlinked() TO wonderapps_dashboard;

-- What still needs a decision. The portal reads only how many lines that is.
CREATE OR REPLACE VIEW wonderapps_dashboard.left_out_check AS
SELECT format('%I.%I', n.nspname, c.relname) AS table_name, 'counted whole: no owner found'::text AS why
FROM pg_catalog.pg_policy p
JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE p.polname = 'wonderapps_dashboard_read'
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policy o WHERE o.polrelid = p.polrelid AND o.polname = 'wonderapps_dashboard_left_out')
  AND NOT EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out_marks m WHERE m.mark = 'no accounts' AND m.table_name = format('%I.%I', n.nspname, c.relname))
UNION ALL
SELECT u, 'has rows without an owner; they are hidden' FROM wonderapps_dashboard.left_out_unlinked() u;
REVOKE ALL ON wonderapps_dashboard.left_out_check FROM PUBLIC;
GRANT SELECT ON wonderapps_dashboard.left_out_check TO wonderapps_dashboard;

SELECT table_name, why FROM wonderapps_dashboard.left_out_check
UNION ALL
SELECT table_name, 'note: ' || link || ' is not followed, it closes a circle' FROM wonderapps_dashboard.left_out_skipped
ORDER BY 2, 1;
