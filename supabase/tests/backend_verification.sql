-- READ-ONLY deployment-review catalog queries. No participant records are read.
SELECT version,name FROM supabase_migrations.schema_migrations ORDER BY version;
SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('mmc_research','mmc_identity','mmc_leaderboard') AND c.relkind='r'
ORDER BY 1,2;
SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname IN ('mmc_research','mmc_identity','mmc_leaderboard') ORDER BY 1,2,3;
SELECT rolname,rolcanlogin,rolbypassrls,rolsuper FROM pg_roles
WHERE rolname IN ('mmc_research_reader','mmc_identity_reader','mmc_research_ingest');
SELECT r.role_name,n.nspname,c.relname,has_table_privilege(r.role_name,c.oid,'SELECT') AS can_read,
 has_table_privilege(r.role_name,c.oid,'INSERT') AS can_insert,
 has_table_privilege(r.role_name,c.oid,'UPDATE') AS can_update,
 has_table_privilege(r.role_name,c.oid,'DELETE') AS can_delete
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN (VALUES ('anon'),('authenticated')) r(role_name)
WHERE n.nspname IN ('mmc_research','mmc_identity','mmc_leaderboard') AND c.relkind='r';
SELECT column_name,data_type,is_nullable FROM information_schema.columns
WHERE table_schema='mmc_research' AND table_name='research_sessions'
AND column_name IN ('delivery_key_hash','payload_hash');
SELECT n.nspname,p.proname,p.prosecdef,p.proconfig,
 has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname IN ('mmc_leaderboard_top','mmc_leaderboard_submit');
-- Inspect function definitions to verify fixed search_path, locking, duplicate-content checks and NULL client_hash.
SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.proname='mmc_leaderboard_submit';
