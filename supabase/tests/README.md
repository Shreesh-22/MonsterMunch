# Local database tests only

Run `npm test --prefix web3d`. `web3d/tests/research.test.mjs` applies both migrations to a fresh disposable
PGlite PostgreSQL engine, not the Supabase project. It creates only local dummy anon/authenticated roles,
checks twelve tables and RLS, indexes, duplicate/FK rejection, denied browser access, scoped server ingestion,
and separated researcher/identity privileges. No database password, service-role key, remote CLI linking,
Edge Function deployment or production SQL execution is required.

Do not run `supabase db push`, apply_migration, or remote SQL for these tests. These design migrations still
require real-project metadata review, institutional authorization, least-privilege login provisioning,
ingestion/auth tests and a development staging plan before any future remote application.

2026-10-15 architecture review: 28/28 unit/database tests pass. Added coverage of all 96 browser-role/table/
operation privilege combinations, server NOLOGIN/NOBYPASSRLS roles, optional provenance round trips and
transaction-local session context expiration. Fresh local gameplay and export browser suites pass 80/80
and 22/22 respectively. See documentation/research/SUPABASE_VERIFICATION_REPORT.md for limitations and logs.

## Backend preparation revision — 2026-10-17

`web3d/tests/backend.test.mjs` now exercises all five local migrations in a disposable PGlite instance:
normalization, exact source KNN/label storage, finalized delivery receipts, transaction rollback, scoped RLS,
identity denial, duplicate/conflicting deliveries, offline outbox acknowledgement/retry, lost response after
commit, leaderboard rate/conflict/null-client-hash behavior and safe Edge request handling. `npm test`
includes these tests. No hosted project is contacted. `backend_verification.sql` is a read-only catalog
checklist for a future authorized inventory; its proposed objects may not exist in the hosted project yet.

The older verification counts/design descriptions above are historical. See
`documentation/SUPABASE_BACKEND_COMPLETION.md` and `SUPABASE_DEPLOYMENT_CHECKLIST.md` for current evidence,
MCP OAuth blocker, migration-history mismatch and remaining activation gates. Do not use tests as approval
to apply SQL remotely. The new research entrypoint is deliberately inert, and uploads remain disabled.
