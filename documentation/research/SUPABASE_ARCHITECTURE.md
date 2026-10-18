# Supabase integration status and database architecture

## Verified remote setup — 2026-10-15

The existing Supabase MCP server is now available and successful live metadata calls verify authentication
and access to project `rkuwptrqfxgatnhyrnih`. No registration, OAuth or configuration changes were needed.
The prior missing-tool blocker is resolved; its internal cause was not determined.

- API URL returned by MCP: `https://rkuwptrqfxgatnhyrnih.supabase.co`.
- Configured `read_only=true`; connected as `supabase_read_only_user`, database `postgres`.
- Live `transaction_read_only=on` and `default_transaction_read_only=on`; no write probe attempted.
- PostgreSQL 17.11 (aarch64 Linux, 64-bit), timezone UTC, row_security on.
- Pre-application inventory contained eight non-system schemas: auth, extensions, graphql, graphql_public, public, realtime, storage, vault.
- Pre-application inventory contained 39 managed tables and three views; no public tables/functions or research schemas/roles.
- Pre-application migration/policy lists were empty. Current research objects and history differ as described below; advisor remains clear.
- Installed extensions: plpgsql 1.0, pgcrypto 1.3, uuid-ossp 1.1, pg_stat_statements 1.11, supabase_vault 0.3.1.
- Catalog ACLs/default ACLs and relevant role attributes were inspected, without selecting participant rows.

Preflight found no name/version collisions and PostgreSQL features were compatible. Authorized application
now created the structure, but the access-design migration history write failed; see status below.
See [verification report](SUPABASE_VERIFICATION_REPORT.md) for table/RLS inventory, grants and limitations.
No passwords or privileged API keys were requested. Remote changes were limited to the two authorized migration submissions and their normal migration-history bookkeeping.

Official references: [Supabase MCP](https://supabase.com/docs/guides/ai-tools/mcp),
[Codex MCP](https://developers.openai.com/codex/mcp),
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security),
[API keys](https://supabase.com/docs/guides/getting-started/api-keys).

## Hosted application status — structure exists, history requires reconciliation

Explicitly authorized application created both schemas and all twelve tables. Foundation succeeded and is
recorded as research_foundation / 20261016025536. The access-design tool call failed with SQLSTATE 23505 on
a duplicate migration-history version; its three roles, grants and 35 policies nevertheless exist remotely.
No retry or repair was attempted. MCP was immediately restored to read_only=true and live read-only access
verified, including with a fresh client. See [setup report](SUPABASE_SETUP_REPORT.md) for exact error/evidence.

Hosted catalog checks verify all twelve tables ENABLE/FORCE RLS, 37 indexes, 17 FKs, 13 unique constraints,
12 primary keys and 69 CHECK constraints. All 96 browser privilege checks deny access; identity is separate.
The three NOLOGIN/NOBYPASSRLS roles exist, with postgres administration memberships and no browser membership.
Security advisor reports no findings. History still lists only foundation, so setup is not fully reconciled.

Server ingestion remains unimplemented and disabled. No records were uploaded, login credentials provisioned,
managed application tables altered, or game deployed. Stop-on-failure prevents further remote writes until a
separately reviewed follow-up; do not replay CREATE statements or silently patch the history ledger.

## Local migration design

`supabase/migrations/202610150001_research_foundation.sql` creates private schemas and twelve normalized tables:

- `mmc_research.research_sessions`: schema version, checkpoint, lifecycle and explicit timing provenance.
- `mmc_identity.session_identity`: optional identity isolated from gameplay and from ordinary research readers.
- `mmc_research.activity_events`: stable ID, session/type/time/phase/item/metadata, unique semantic dedupe keys.
- `mmc_research.training_plans`, `training_responses`: intended order and exact student responses/measurements.
- `mmc_research.knn_models`: K, encoder version, vocabulary/ranges and student training vectors.
- `mmc_research.encounters`, `prediction_explanations`, `prediction_neighbors`: separate student/monster decisions,
  query/explanation snapshots, evaluation and individually ranked supporting examples.
- `mmc_research.feedback_records`, `retraining_events`: optional corrections and before/after results/model history.
- `mmc_research.session_results`: actual counts, accuracy and confused-item IDs.

Source IDs are text for backward compatibility; new session UUIDs and old diagnostic IDs need no destructive
re-keying. Composite foreign keys prevent cross-session neighbor/explanation/result associations. Session,
item/time and FK indexes support researcher queries. Unique constraints prevent duplicate source IDs, order,
neighbor rank/item and semantic activity events. Timestamps are timestamptz; measured times and distances use
finite double precision; explicit nested features, variable metadata and versioned vectors use JSONB.
Measurements are not collapsed into one session JSON blob. SQL column `field_status` retains the tagged
missing-value states/reasons for flexible optional fields; future ingestion must preserve them, not write
fabricated defaults. JSON numeric fidelity is bounded by the existing JavaScript/PostgreSQL float8 model.

No automatic deletion/cascades are added. Retention and erasure must be approved and run as explicit privileged
workflows, with identity access separately authorized. Future model/result versions use new IDs.

## Access design (hosted objects verified; migration history incomplete)

`202610150002_research_access_design.sql` defines NOLOGIN/NOBYPASSRLS groups. There is no browser membership:

- `mmc_research_reader`: approved server-side access to nonidentity research tables only.
- `mmc_identity_reader`: separate approval for identifiable rows, not inherited by the research reader.
- `mmc_research_ingest`: a future trusted ingestion server role, scoped to one verified session per transaction.

All twelve tables have ENABLE/FORCE RLS. PUBLIC, anon and authenticated receive no schema/table access or
policies. No anonymous read/update paths, JWT researcher-claim shortcut, browser admin credential, security-
definer RPC, DELETE grant or researcher write grant is created. Research reader SELECT policies are broad
only within a server-only role with postgres administration membership; further membership requires institutional approval.
Identity ingestion remains deliberately denied until separately specified and approved.

The ingestion policy checks `mmc.authorized_session_id`, which **is not itself proof of ownership**. Only a
trusted server holding a separately provisioned least-privilege login may set it after validating a real,
server-issued session capability and authorization/consent. Never grant that role to browser users or expose
arbitrary SQL/GUC setters. The migration provisions group roles, not credentials, login access or an endpoint.
Safe authentication/session issuance remains unresolved, so this design is not activated.

## Future ingestion contract — no implementation or activation

`src/research/upload.ts` contains interfaces and a disabled transport that always rejects. No fetch, Supabase
SDK, upload worker, endpoint, retry timer or environment-triggered switch is wired to the game.

Before activation, approve and implement:

1. A trusted server issues short-lived, signed or opaque session capabilities after approved classroom/consent
   checks. A guessed client session ID, public project key or classroom-wide browser secret is insufficient.
2. Validate TLS, allowed Origin/CSRF controls, capability/session binding and the versioned payload server-side.
   Start with an explicit proposed 1 MiB request ceiling, 100 events per batch, 30 requests/minute/session and
   a global classroom/IP abuse limit; calibrate and approve these before enabling. Do not persist IPs as research data.
3. Begin a DB transaction, set the verified session context locally, validate foreign keys/ownership, insert
   finalized immutable child records idempotently and update only approved session progress fields. Replayed identical IDs
   succeed; conflicting content for an existing immutable ID must fail and be investigated.
4. Return a receipt of accepted IDs plus idempotency key. Persist a local outbox keyed by stable record IDs;
   remove pending markers only after durable server acknowledgement. Do not erase local research records.
5. Retry offline failures with bounded exponential backoff and jitter; pause on auth/consent failure. Handle
   partial receipts, offline restarts, payload limits, conflict responses and cancellation explicitly.
6. Researchers authenticate through an institution-approved server mechanism with MFA/audit logging and
   least-privilege assignment. There is no researcher authentication or central dashboard in the static game.

These are requirements, not claims that an ingestion service exists. PostgreSQL/catalog metadata and grants
are now inspected; effective exposed schemas, full Auth settings and the future administration path still
require verification. The MCP connection no longer needs a restart to provide tools in this session.
Never apply either migration to the linked project as a test. Automated checks use an isolated PGlite engine.

## Environment and credentials

`web3d/.env.example` documents public nickname policy, commented future URL/publishable-key placeholders and
server-only secrets/settings. No live keys or credentials are present. Public keys identify a project; they
do not authorize research access. Server secrets must never have a VITE_ prefix or enter a static bundle.
The app functions without Supabase configuration. Existing .env files were not read, replaced or committed.

## Local review follow-up — 2026-10-15

The two unchanged files define the hosted objects now verified; migration 002 lacks its history entry. Migration 001 must precede 002: schemas/tables must exist
before grants/policies. They intentionally fail on colliding names rather than adopting unknown existing
objects. Hosted postgres has CREATEROLE and database CREATE privilege, and no extra extension is required.
Effective API schema exposure and migration-history reconciliation remain pending.
The SQL uses core PostgreSQL types/functions only; it does not require UUID/crypto extensions.

Compatibility corrections in migration 001:

- Added object-shaped `field_status` to sessions, activity events, training plans/responses, explanations and
  results. Encounters, feedback and retraining already had it; identity has its dedicated status/reason.
- A completed session may retain an unknown completion timestamp. No invented timestamp is required.
- Encounter animation identifiers follow schema v1's string contract, including historical/custom values.
- Feedback kinds are constrained to the five schema v1 values.

Migration 002 permits session provenance to update alongside progress. It still provides no child UPDATE,
identity INSERT or DELETE permission. An incremental uploader cannot assume upserts will succeed: initial
activation should accept finalized child snapshots only. Partial active encounters/models/results remain
local until finalized; session progress can update. A future revision protocol needs separately reviewed
column grants, concurrency rules and RLS. Do not solve replay conflicts with broad UPDATE policies.

### Lossless schema-v1 mapping contract for future ingestion

All tagged optional source fields retain their source camelCase names in `field_status`. Each entry stores
`{status:'recorded'}` or `{status:'not_collected'|'not_applicable',reason:'original reason'}`; recorded values
live in typed columns/JSONB, missing values are SQL NULL. Preserve reasons verbatim, subject to approved
privacy validation. Empty `{}` defaults support local SQL fixtures; they do not authorize an ingestion server
to discard provenance. The server must reject missing required provenance for a versioned payload.

Session provenance also stores the outer `identity`, `trainingPlan`, `knn` and `results` states so absent
optional rows are distinguishable from not-applicable data. Never copy identity values into session metadata.
Identity nickname status/reason stays exclusively in `mmc_identity.session_identity`. Activity `itemId` and
`dedupeKey`, training priorities/completion, explanation encounter links, results completion and all optional
encounter/feedback/retraining fields retain their tagged states. Encounter `explanationId` is represented by
the linked explanation's encounter FK plus provenance; the server must verify both directions agree.

`knn_models.id` has no direct source model ID in v1: derive it deterministically with the existing stable ID
utility and a documented version key; never merge different snapshots. Neighbor IDs likewise derive from
explanation ID and rank. Feedback/retraining before/after result IDs must reference the same session and be
inserted after results. Missing feedback/retraining remains zero rows, not synthetic questionnaires.

Insertion order: sessions; separately authorized identity (disabled); activity/training/model/encounters;
explanations; neighbors; results; feedback/retraining. FK checks are immediate. Validate the complete bundle
with the canonical Zod schema before normalization, then verify ownership and referenced version IDs.
SQL checks reinforce integrity; JSONB shape checks do not replace validation of feature keys, vector lengths,
neighbor vote semantics, timestamp provenance or optional status/value correspondence.

The normalization/upload implementation does not exist yet. Local export compatibility and SQL storage
capability are tested; an end-to-end JSON-to-database ingestion round trip is still a prerequisite to activation.

## Supabase-specific security boundaries

Catalogs confirm `service_role` and the read-only inspection role have BYPASSRLS. FORCE RLS is not a limit
on those roles: do not use them as ingestion identities, distribute them to browsers, or query participant
rows during metadata audits. The intended server login must be non-bypass and receive only the approved
research group membership; no such login is created here. Hosted postgres administration also bypasses RLS.

The inspected default ACLs grant broad access to postgres-created objects in public (including browser
roles); these are schema-specific, with no global entries returned. The proposed private schemas avoid
those defaults and explicitly revoke browser privileges. Keep research/identity outside exposed schemas.
Default privileges are creator-specific: review each future owner and each added table/function. Existing
managed Auth/Storage/Realtime grants and managed event triggers were inspected only and remain untouched.
No advisor findings does not imply that every managed table has RLS or that all auth settings are secure.

A nonsecret GET of `/auth/v1/settings` using an enabled publishable key confirms email signup is enabled,
email auto-confirm is disabled, anonymous/phone/external OAuth sign-in are disabled, and SAML is disabled.
No key was stored in source/configuration or documentation; no service-role key was requested. Existing
email signup is not proof of approved student/researcher identity management. No account was created.
MFA enforcement, password protections, redirect allowlist, token lifetime, rate limits, project region and
institutional compliance remain unverified. The MCP has no full Auth settings tool, and allowlisted
PostgREST role/database settings returned no entries; do not infer the effective exposed-schema list.

Before activation: obtain research/privacy/provider/region approval, consent/assent and identity policy,
retention/erasure decisions, researcher authorization/MFA/audit requirements, then implement disabled local
normalization/ingestion with synthetic round-trip and adversarial tests. Any staging migration, remote
schema change or production activation requires separate authorization. Uploads remain disabled now.
