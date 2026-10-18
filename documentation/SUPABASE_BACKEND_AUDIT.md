# Supabase backend audit — 2026-10-17

Scope: backend-only local preparation. No remote mutations, deployments, credential changes, student uploads or collection activation.

## Preservation

Working tree includes substantial tracked modifications and untracked Phase 3 code. Pre-edit snapshot:
`/Users/shreesh22/Documents/Monster_Munch_City_backend_backups/before_backend_20261017_213025`.
Contains complete src/tests/Supabase/documentation copies, package/config examples, git status and binary diff.

## Existing implementation

- Canonical strict research schema v1, local recorder with stable IDs/semantic dedupe, versioned persistence and JSON/12-table CSV ZIP exports.
- Original two research migrations: 2 private schemas, 12 tables, 37 indexes, 35 policies and three NOLOGIN/NOBYPASSRLS roles. Identity-reader access separated; no browser grants or role memberships.
- Research transport is an interface and throwing disabled implementation; CENTRALIZED_COLLECTION_ENABLED remains false. No live research HTTP endpoint/worker is wired to gameplay.
- Phase 2 global leaderboard already has separate private tables, limited public ranking RPC, server-only validating submit RPC, shared rules, Edge handler, client retry queue and local fallback.
- Leaderboard migration 202610180001_global_leaderboard.sql and mmc-leaderboard-submit exist locally. Their presence does not establish hosted deployment.
- Existing synthetic PGlite tests cover roles/RLS, source KNN accuracy, exports, score constraints and Edge handler behavior.

## Live verification status

MCP get_project_url, list_migrations, get_advisors and list_edge_functions all failed before inspection with:
`OAuth token refresh failed: Failed to parse server response`.
Registration is not treated as connectivity. Existing MCP configuration was not changed. No participant tables/records were queried.

Historical, not freshly verified: setup report records project rkuwptrqfxgatnhyrnih, PostgreSQL 17.11, and repaired hosted versions 20261016025536/research_foundation and 20261016025537/research_access_design. The older verification/architecture documents retain pre-repair text; the setup report is the later history authority. Current remote inventory/policies/advisor and pending leaderboard status remain unverified until MCP OAuth is restored.

Independent read-only CLI projects list succeeded: project rkuwptrqfxgatnhyrnih, Shreesh-22's Project, ACTIVE_HEALTHY, us-east-1, database host db.rkuwptrqfxgatnhyrnih.supabase.co, PostgreSQL 17.11.0.003. This verifies project metadata, not table/policy inventory. Local MCP configuration still scopes that project with read_only=true; live transaction-read-only settings cannot be reverified while OAuth is failing.

Original local versions 202610150001/202610150002 differ from the hosted versions above. Never blindly db push, reset linked, replay these files or automatically repair history. Preserve their bytes and hashes.

## Issues identified before implementation

1. Research schema storage capability was tested but no normalization/atomic database round trip or durable client outbox existed.
2. No consent/capability issuer or restricted ingestion login exists. Session IDs and public keys cannot authorize a student upload. Existing identity schema cannot store newer first/last name exports; identity ingestion must stay off rather than silently dropping them.
3. Schema v1 results.score means count of correct predictions, not the newer signed arcade points. It has no game-version/pseudonymous participant field distinct from session ID, nor dedicated five-stage/clue/replay records. Do not reinterpret or expand collection; document approval proposals.
4. Leaderboard SQL rate counting was race-prone; duplicate keys did not compare payloads. Daily cleanup ran only on submissions; entry client_hash was retained despite rate-event pruning.
5. Edge body limits were checked only after req.text allocated the full body; leaderboard HMAC failures could escape safe error handling. Deployment configuration was absent.
6. Leaderboard permits plausible browser-generated scores and first-name-plus-initial display only; neither proves earned scores nor guarantees deidentification. CORS is not authentication, forwarded IP trust requires gateway verification, and shared classroom NAT can trigger limits.
7. Local leaderboard configuration/queue validation and acknowledgement handling need adversarial checks; offline success must not depend on Supabase.

Implementation results, exact files, test evidence, approval gates and deployment order are recorded in SUPABASE_BACKEND_COMPLETION.md and SUPABASE_DEPLOYMENT_CHECKLIST.md after completion.

## Final audit disposition

Local tests now pass (130 unit/database, 17 cross-device leaderboard browser and 35 gameplay checks; strict TypeScript/production build/Deno Edge checks pass). The normalization/transaction/outbox/handler preparation is implemented and tested, but the production capability issuer/verifier, approved shared budget and actual restricted DB-pool binding remain unwired. The research entrypoint is inert and the game has no upload hook. Receipt/hardening migrations are local proposals only. See the completion report and deployment checklist for all remaining gates; no hosted functionality is claimed newly deployed or database inventory freshly verified.
