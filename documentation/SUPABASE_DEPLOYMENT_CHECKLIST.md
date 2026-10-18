# Supabase deployment checklist — NOT executed

Target under review: rkuwptrqfxgatnhyrnih. This task did not authorize hosted changes or collection activation.
Use the completion report for evidence boundaries. Every unchecked deployment/activation item remains a gate.

## 1. Restore read-only verification first

- Reauthenticate the existing Supabase MCP OAuth connection; do not duplicate/reinstall it or change read_only=true. Current error: OAuth token refresh failed / Failed to parse server response.
- Reverify project identity, live read-only settings, PostgreSQL version, migration history, tables/columns, roles/memberships, indexes/constraints, RLS/grants, function bodies, exposed API schemas, Edge Functions and security advisor. Use catalog queries only; do not browse participant rows.
- Run/read `supabase/tests/hosted_verification.sql`, `leaderboard_verification.sql` and `backend_verification.sql` according to their documented scopes. Some proposed objects do not yet exist; inventory first, do not treat absent pending objects as authorization to create them.
- CLI projects list verified project metadata only. Historical inventory and repaired history are not substitutes for fresh hosted comparison.

## 2. Review migration history and exact hashes

- Expected HISTORICAL entries: 20261016025536 research_foundation and 20261016025537 research_access_design. Stop if actual history differs.
- Local original names are 202610150001 and 202610150002. Preserve them. Verify SHA-256 against `documentation/backend-verification/migration-manifest.json` and earlier SUPABASE_SETUP_REPORT.md.
- Never blindly execute `supabase db push`, `db reset --linked`, migration repair, old research SQL or manual history-table writes.
- Prepare a separately approved isolated deployment worktree/baseline only after remote metadata confirms the existing objects and history. Reviewed temporary copies may map original research SQL to hosted versions; do not overwrite/rename originals. This mapping is a plan, not an automatically executed repair.
- Determine whether the existing Phase 2 leaderboard migration is already hosted. Its status is currently unknown. If present, compare schema/function definitions and history before considering any new SQL.
- Proposed pending files: 202610180001_global_leaderboard.sql (if absent), 202610180002_research_delivery_receipts.sql and 202610180003_global_leaderboard_hardening.sql. Review every statement, creator/default privileges and locks; do not infer absence from a local filename.
- If the two hosted research migrations are already correct, never rerun them. Receipt columns apply only to the existing private schema. Keep all schema changes additive/reviewable and separately authorized.

## 3. Institutional/security decisions

- Approve student consent/assent, allowed fields, identity/public-name policy, provider/region, retention/withdrawal/erasure and approved researcher access/MFA/auditing.
- Decide whether first name + last initial is permissible for the public board; it is still personal information. A client cannot prove a plausible score was earned. Decide whether that integrity model is appropriate before enabling it.
- Game-version, longitudinal participant code, arcade points and detailed learning-view telemetry are recommendations only. Do not add or backfill them without protocol/schema approval.
- Research identity upload remains unavailable. The existing nickname-only table does not support full first/last name ingestion; do not broaden grants or silently drop identity fields.
- Verify private schemas are not API-exposed and anon/authenticated have no research/identity table access or restricted-role membership. FORCE RLS does not constrain service_role/admin/BYPASSRLS.

## 4. Environment configuration (names only)

### Existing leaderboard server

- Platform server-only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; never a VITE_ secret or browser value.
- MMC_LEADERBOARD_SALT: approved secret manager value of at least 32 random characters.
- MMC_ALLOWED_ORIGINS: exact approved scheme/host/port origins; no wildcard.
- Verify gateway forwarding-header sanitization before relying on HMAC IP limits; test shared classroom NAT rates. Approve the existing 4/minute/client, 20/hour/client, 300/minute/global thresholds.
- Configure scheduled pruning of old rate_events (the RPC's opportunistic pruning is not a scheduled guarantee); review historical entry client_hash erasure separately. The new migration does not erase historical rows or change infrastructure logs.

### Existing optional public build

- VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are public configuration, not authorization.
- VITE_GLOBAL_LEADERBOARD remains off unless separately approved/configured; retain local fallback.
- VITE_COLLECT_NICKNAMES/name settings are a preexisting UI choice, not consent or authentication. No actual .env values were read/changed in this task.

### Future research binding — NOT configured/activated

- Choose the institutional identity/capability issuer and verifier, collection approval/expiry/revocation rules, exact origins and shared abuse-budget implementation.
- Provision a restricted TLS PostgreSQL server login/pool through an approved secret manager only after authorization. It must not be superuser/BYPASSRLS; membership/transaction role must be limited to mmc_research_ingest. No research login/password was created here.
- Bind the tested Database.transaction interface to a real transaction pool with rollback, finite connect/query/request timeouts, TLS validation, pooling and no payload/credential logs.
- Reconcile the proposed capability mechanism with verify_jwt=true; custom opaque capabilities are not automatically valid Supabase Auth JWTs. Review any gateway change separately.
- Implement the explicit client FutureResearchTransport only after approval; keep stable keys, exact snapshots, complete receipts, timeouts and status-aware retry errors. No transport is currently wired to the game.
- `RESEARCH_INGESTION_ENABLED` in old example comments is not an activation switch. The new function entrypoint hardcodes disabled, has no origins, authorizer or DB connection. Changing an environment variable cannot activate it.

## 5. Reproduce local checks before an authorized staging release

From web3d:

```sh
npm test
npm run typecheck
npm run build
npx --yes deno@2.5.4 check --frozen --config ../supabase/functions/deno.json \
  ../supabase/functions/mmc-leaderboard-submit/index.ts \
  ../supabase/functions/mmc-research-ingest/index.ts
npm run test:leaderboard-browser
```

The leaderboard browser suite starts a localhost Vite server and disposable PGlite-backed HTTP stand-in. It applies all five local migrations; no hosted project is used. Browser verification here also blocked off-machine network access. Unit tests cover exports, RLS, exact source KNN data, receipts/retries, rollback, malformed inputs, identity isolation and response-loss-after-commit. Docker's daemon is currently unavailable; a real local Supabase/PostgreSQL multi-connection and Edge gateway run remains necessary. Deno checks validate imports/types; they are not a deployed runtime claim.

## 6. Authorized staging deployment order

These are future steps requiring approval, not commands already executed:

1. Complete the read-only inventory, history reconciliation PLAN and hash review; approve an isolated staging target and pending migration list.
2. Snapshot approved schema/security metadata and prepare a tested rollback/recovery plan. Do not copy student data into staging.
3. Apply only verified pending migrations in reviewed dependency order. Stop on failure; capture redacted diagnostics; do not drop/recreate objects or improvise repairs.
4. Verify constraints/indexes/grants/policies and SECURITY DEFINER/search_path/EXECUTE ACLs before exposing functions. Re-run Supabase security advisor and record remediation URLs/findings.
5. Deploy the leaderboard function only when its server secrets/origins/rate limits are approved. Its explicitly public auth mode uses verify_jwt=false; validate abuse controls rather than assuming the public key authenticates students.
6. Leave research ingress disabled until the real trusted auth/budget/transaction bindings and research approvals are reviewed. Deploying the inert research entrypoint is optional and does not complete that work.
7. Use synthetic identities/data only for authorized staging smoke tests. Confirm public reads contain only approved leaderboard fields, direct writes/private reads fail, research sessions cannot cross-read, identity is inaccessible, malformed/conflicting uploads roll back, and lost responses replay idempotently.
8. Separately approve any game publication/global enablement/research activation. Do not publish frontend Phase 3 changes as part of backend work.

## 7. Rollback and post-deployment

- Prefer disabling the public feature/Edge endpoint and restoring the known handler while retaining pending local data. Do not reset the linked database or delete rows to silence errors.
- Receipt columns/index are backward-compatible nullable additions; do not drop them as automatic cleanup. Review any hardening rollback's locking/retention/privacy impact before changing the function again.
- Old data/failed migration state must be investigated before any destructive remedy. Do not rerun already-applied research migrations or directly edit migration history.
- Verify deployed function version/configuration, exact project, schema exposure, security advisor and synthetic access-denial/idempotency tests. Keep real student uploads disabled until all gates are approved.
- Monitor aggregate error/status/latency/rate counters and DB resource usage without logging payloads, names, capabilities, raw IPs or credentials. Establish actual retention jobs, erasure requests, researcher permissions and incident ownership.
- Recheck client fallback/offline exports and collect no new fields through monitoring. Whole-class concurrency, actual proxy headers, pool timeouts, capability revocation and institution-approved Auth settings remain staging checks.

No approval is required to review these local artifacts. Hosted migration/function deployment, restricted-login provisioning and student collection each require explicit separate authorization and the relevant research/security approvals.
