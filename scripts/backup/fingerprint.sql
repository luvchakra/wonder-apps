-- One line per table (row count and a hash of every row), one per sequence, and one per kind of
-- object. Run on the live database and on a restored copy, the output must be identical.
-- Prints names, counts and hashes, never a value. Expects psql with -At and the variable
-- `schemas` (comma-separated).
set timezone = 'UTC';
set search_path = pg_catalog;
select format(
  $q$select 'table %1$s.%2$s', count(*), md5(coalesce(string_agg(h, '' order by h), '')) from (select md5(t::text) h from %1$I.%2$I t) x$q$,
  n.nspname, c.relname)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'm') and n.nspname = any (string_to_array(:'schemas', ','))
order by n.nspname, c.relname
\gexec
select 'sequence ' || schemaname || '.' || sequencename, last_value from pg_sequences
where schemaname = any (string_to_array(:'schemas', ',')) order by 1;
select 'functions', count(*), md5(coalesce(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text), ''))
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where p.prokind in ('f', 'p') and n.nspname = any (string_to_array(:'schemas', ','));
select 'views', count(*) from pg_views where schemaname = any (string_to_array(:'schemas', ','));
select 'indexes', count(*) from pg_indexes where schemaname = any (string_to_array(:'schemas', ','));
select 'row policies', count(*) from pg_policies where schemaname = any (string_to_array(:'schemas', ','));
select 'row security on', count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relrowsecurity and n.nspname = any (string_to_array(:'schemas', ','));
select 'constraints', count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
where n.nspname = any (string_to_array(:'schemas', ','));
select 'triggers', count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal and n.nspname = any (string_to_array(:'schemas', ','));
