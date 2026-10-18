-- READ-ONLY checks for the hosted project after applying 202610180001_global_leaderboard.sql.
-- Run each query separately in the SQL editor (or via a read-only MCP connection). Nothing here writes data.
-- Expected results are in the comments. Also re-run supabase/tests/hosted_verification.sql: every research
-- check must be unchanged.

-- 1. The new schema and its two tables exist; RLS is enabled AND forced on both.
--    Expect: entries | t | t   and   rate_events | t | t
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'mmc_leaderboard' AND c.relkind = 'r' ORDER BY 1;

-- 2. Policies exist only for the table owner (no anon / authenticated / public policy).
--    Expect: two rows named owner_all, roles = {postgres} (or the migration owner)
SELECT tablename, policyname, roles, cmd FROM pg_policies WHERE schemaname = 'mmc_leaderboard' ORDER BY 1;

-- 3. Browser roles have no table privileges and no schema usage.
--    Expect: 0 rows, then f | f
SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
WHERE table_schema = 'mmc_leaderboard' AND grantee IN ('anon', 'authenticated', 'PUBLIC');
SELECT has_schema_privilege('anon', 'mmc_leaderboard', 'USAGE') AS anon_usage,
       has_schema_privilege('authenticated', 'mmc_leaderboard', 'USAGE') AS auth_usage;

-- 4. Function privileges. Expect: submit → anon f, authenticated f, service_role t;  top → anon t, authenticated t
SELECT 'submit' AS fn,
  has_function_privilege('anon', 'public.mmc_leaderboard_submit(text,integer,integer,integer,integer,integer,text,text)', 'EXECUTE') AS anon,
  has_function_privilege('authenticated', 'public.mmc_leaderboard_submit(text,integer,integer,integer,integer,integer,text,text)', 'EXECUTE') AS authenticated,
  has_function_privilege('service_role', 'public.mmc_leaderboard_submit(text,integer,integer,integer,integer,integer,text,text)', 'EXECUTE') AS service_role
UNION ALL
SELECT 'top',
  has_function_privilege('anon', 'public.mmc_leaderboard_top(integer,uuid)', 'EXECUTE'),
  has_function_privilege('authenticated', 'public.mmc_leaderboard_top(integer,uuid)', 'EXECUTE'),
  has_function_privilege('service_role', 'public.mmc_leaderboard_top(integer,uuid)', 'EXECUTE');

-- 5. Both functions are SECURITY DEFINER with a fixed, empty search_path.
--    Expect: two rows, prosecdef = t, proconfig = {search_path=""}
SELECT proname, prosecdef, proconfig FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'mmc_leaderboard_%' ORDER BY 1;

-- 6. The public read returns only the approved columns.
--    Expect: rank, display_name, score, correct_count, items_completed, is_you
SELECT pg_get_function_result('public.mmc_leaderboard_top(integer,uuid)'::regprocedure);

-- 7. Migration history: the two research entries unchanged + exactly one new leaderboard entry.
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;
