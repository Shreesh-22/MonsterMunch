-- Read-only catalog checks. Run after the two approved migrations; no participant rows are read.
SELECT nspname FROM pg_namespace WHERE nspname IN ('mmc_research','mmc_identity') ORDER BY 1;
WITH expected(schema_name,table_name) AS (VALUES
 ('mmc_research','research_sessions'),('mmc_identity','session_identity'),
 ('mmc_research','activity_events'),('mmc_research','training_plans'),
 ('mmc_research','training_responses'),('mmc_research','knn_models'),
 ('mmc_research','encounters'),('mmc_research','prediction_explanations'),
 ('mmc_research','prediction_neighbors'),('mmc_research','session_results'),
 ('mmc_research','feedback_records'),('mmc_research','retraining_events'))
SELECT e.*, c.oid IS NOT NULL AS table_exists,
 coalesce(c.relrowsecurity,false) AS rls_enabled,coalesce(c.relforcerowsecurity,false) AS rls_forced
FROM expected e LEFT JOIN pg_namespace n ON n.nspname=e.schema_name
LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.table_name AND c.relkind='r'
ORDER BY 1,2;
SELECT n.nspname AS schema,c.relname AS table_name,k.conname,k.contype,k.convalidated,
 pg_get_constraintdef(k.oid) AS definition
FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('mmc_research','mmc_identity') ORDER BY 1,2,3;
SELECT schemaname,tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname IN ('mmc_research','mmc_identity') ORDER BY 1,2,3;
SELECT rolname,rolcanlogin,rolsuper,rolbypassrls FROM pg_roles
WHERE rolname IN ('mmc_research_reader','mmc_identity_reader','mmc_research_ingest') ORDER BY 1;
SELECT parent.rolname AS granted_role,member.rolname AS member
FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid JOIN pg_roles member ON member.oid=m.member
WHERE parent.rolname IN ('mmc_research_reader','mmc_identity_reader','mmc_research_ingest') ORDER BY 1,2;
SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname IN ('mmc_research','mmc_identity') ORDER BY 1,2,3;
SELECT n.nspname AS schema,c.relname AS table_name,r.role_name,p.permission,
 has_schema_privilege(r.role_name,n.oid,'USAGE') AS schema_usage,
 has_table_privilege(r.role_name,c.oid,p.permission) AS allowed
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN (VALUES ('anon'),('authenticated')) r(role_name)
CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE')) p(permission)
WHERE n.nspname IN ('mmc_research','mmc_identity') AND c.relkind='r' ORDER BY 1,2,3,4;
-- Identity reader: SELECT on identity only. Research reader/ingest: no identity schema/table access.
SELECT r.rolname,
 has_schema_privilege(r.rolname,'mmc_identity','USAGE') AS identity_schema_usage,
 has_table_privilege(r.rolname,'mmc_identity.session_identity','SELECT') AS identity_read,
 has_table_privilege(r.rolname,'mmc_identity.session_identity','INSERT') AS identity_insert
FROM pg_roles r WHERE r.rolname IN ('mmc_research_reader','mmc_identity_reader','mmc_research_ingest') ORDER BY 1;
