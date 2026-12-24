-- The schemas to copy: every one except those Supabase creates and looks after in each project.
-- A schema the site adds later is picked up without a change here.
select nspname from pg_namespace
where nspname !~ '^pg_'
  and nspname not in ('information_schema', 'auth', 'storage', 'realtime', 'vault', 'extensions',
                      'graphql', 'graphql_public', 'pgbouncer', 'supabase_functions', 'net', 'cron')
order by 1
