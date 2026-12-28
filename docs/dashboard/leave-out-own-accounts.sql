-- Keeps our own and test accounts out of every number on the founder dashboard.
--
-- One file for every app. Run it in the app's database as the owner (the `postgres` role), AFTER:
--   1. docs/dashboard/<app>-readonly.sql, which makes the read-only role and its policies, and
--   2. the app's own migration that makes the view `wonderapps_dashboard.left_out` (guide: README, Test accounts):
--        id    text  the id of a person, member, household, business or tenant that must never be counted
--        kind  text  what it is, for people reading it
--      The rule for who is in it lives in the app. No address is ever in the view, in this file or in any repository.
--
-- How: the dashboard's role sees rows only through the policy `wonderapps_dashboard_read` on each table. This file
-- replaces "every row" in those policies by "every row that doesn't belong to someone in left_out", so no query has to
-- remember it. Safe to run again, and it MUST be run again whenever the role script was, because that resets the policies.
--
-- Afterwards `SELECT * FROM wonderapps_dashboard.left_out_check;` lists the tables that are still counted whole.
-- Empty = done. A table with nobody's data in it (a check of outside job sites, say) is marked by hand:
--   COMMENT ON POLICY wonderapps_dashboard_read ON <schema>.<table> IS 'no accounts here';
-- The portal says "test accounts are still counted" for this app until that list is empty.

DO $$
BEGIN
  IF to_regclass('wonderapps_dashboard.left_out') IS NULL THEN
    RAISE EXCEPTION 'Make the view wonderapps_dashboard.left_out (id text, kind text) first';
  END IF;
  IF EXISTS (SELECT 1 FROM wonderapps_dashboard.left_out WHERE id IS NULL) THEN
    RAISE EXCEPTION 'wonderapps_dashboard.left_out has a row without an id: every number would become zero';
  END IF;
END $$;

REVOKE ALL ON wonderapps_dashboard.left_out FROM PUBLIC;
GRANT USAGE ON SCHEMA wonderapps_dashboard TO wonderapps_dashboard;
GRANT SELECT (id) ON wonderapps_dashboard.left_out TO wonderapps_dashboard;

DO $$
DECLARE
  -- Columns that say whose row it is. An id is unique across tables, so one list of ids serves them all.
  owners constant text[] := ARRAY[
    'household_id', 'business_id', 'tenant_id', 'creator_id',
    'profile_id', 'actor_profile_id', 'user_id', 'actor_id', 'created_by_creator_id',
    'created_by', 'uploaded_by', 'requested_by', 'author_id',
    'member_id', 'recipient_member_id', 'created_by_member_id', 'decided_by_member_id', 'approver_member_id'];
  -- The people and customers themselves.
  roots constant text[] := ARRAY['profiles', 'households', 'household_members', 'businesses', 'tenants', 'creators'];
  -- Lists of staff, demo and sandbox accounts that the queries use to leave rows out themselves.
  lists constant text[] := ARRAY['platform_admins', 'demo_seed_batches', 'platform_tenants'];
  done oid[] := '{}';
  t record;
  f record;
  rule text;
BEGIN
  -- First the tables that name their owner; then, step by step, those that only point to such a table.
  FOR step IN 0 .. 4 LOOP
    FOR t IN
      SELECT c.oid, n.nspname AS s, c.relname AS r
      FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE p.polname = 'wonderapps_dashboard_read' AND NOT c.oid = ANY (done)
        AND coalesce(obj_description(p.oid, 'pg_policy'), '') <> 'no accounts here'
      ORDER BY 2, 3
    LOOP
      IF t.r = ANY (lists) THEN
        EXECUTE format('COMMENT ON POLICY wonderapps_dashboard_read ON %I.%I IS %L', t.s, t.r, 'no accounts here');
        CONTINUE;
      END IF;
      rule := NULL;
      IF step = 0 THEN
        SELECT string_agg(format('(%1$I IS NULL OR %1$I::text NOT IN (SELECT o.id FROM wonderapps_dashboard.left_out o))', a.attname), ' AND ' ORDER BY a.attnum)
          INTO rule
        FROM pg_attribute a
        WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
          AND (a.attname = ANY (owners) OR (a.attname = 'id' AND t.r = ANY (roots)));
      ELSE
        FOR f IN
          SELECT ca.attname AS child, pa.attname AS parent, pn.nspname AS ps, pc.relname AS pr
          FROM pg_constraint k
          JOIN pg_class pc ON pc.oid = k.confrelid JOIN pg_namespace pn ON pn.oid = pc.relnamespace
          JOIN pg_attribute ca ON ca.attrelid = k.conrelid AND ca.attnum = k.conkey[1]
          JOIN pg_attribute pa ON pa.attrelid = k.confrelid AND pa.attnum = k.confkey[1]
          WHERE k.contype = 'f' AND k.conrelid = t.oid AND k.confrelid <> t.oid AND cardinality(k.conkey) = 1
            AND k.confrelid = ANY (done)
          ORDER BY 1
        LOOP
          -- The role needs the parent's id, and nothing else of it, to follow the link.
          EXECUTE format('GRANT SELECT (%I) ON %I.%I TO wonderapps_dashboard', f.parent, f.ps, f.pr);
          rule := concat_ws(' AND ', rule, format('(%1$I IS NULL OR %1$I IN (SELECT x.%2$I FROM %3$I.%4$I x))', f.child, f.parent, f.ps, f.pr));
        END LOOP;
      END IF;
      CONTINUE WHEN rule IS NULL;
      EXECUTE format('ALTER POLICY wonderapps_dashboard_read ON %I.%I USING (%s)', t.s, t.r, rule);
      done := done || t.oid;
    END LOOP;
  END LOOP;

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
END $$;

-- What is still counted whole. The portal reads only how many tables that is.
CREATE OR REPLACE VIEW wonderapps_dashboard.left_out_check AS
SELECT format('%I.%I', n.nspname, c.relname) AS table_name
FROM pg_catalog.pg_policy p
JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE p.polname = 'wonderapps_dashboard_read'
  AND pg_catalog.pg_get_expr(p.polqual, p.polrelid) = 'true'
  AND coalesce(pg_catalog.obj_description(p.oid, 'pg_policy'), '') <> 'no accounts here';
REVOKE ALL ON wonderapps_dashboard.left_out_check FROM PUBLIC;
GRANT SELECT ON wonderapps_dashboard.left_out_check TO wonderapps_dashboard;

SELECT table_name AS "still counted whole" FROM wonderapps_dashboard.left_out_check ORDER BY 1;
