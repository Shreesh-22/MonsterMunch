# Supabase hosted verification — 2026-10-15

Current project: **rkuwptrqfxgatnhyrnih**, PostgreSQL 17.11. Live API URL matches the intended project.
The database structure exists, but migration history remains incomplete after the second tool call failed.
This report supersedes earlier preflight statements that research schemas/tables were absent.

## Migration application status

- Foundation file: successfully applied unchanged as research_foundation / version 20261016025536.
- Access-design file: submitted unchanged next; apply_migration returned SQLSTATE 23505, duplicate
  schema_migrations_pkey version 20261016025536. Its roles/grants/policies nevertheless exist remotely.
- History lists only foundation. No retry, ledger repair, destructive cleanup or other write followed.
- MCP was immediately restored to read_only=true. Both live read-only settings are on, including on a fresh
  client; role is supabase_read_only_user. No migration write tool appears in the fresh read-only catalog.

## Hosted metadata/security results

| Check | Actual result |
| --- | --- |
| Private schemas | mmc_research and mmc_identity exist |
| Tables | All 12 expected tables exist |
| RLS | Enabled and forced on all 12 |
| Indexes | 37 |
| Constraints | 12 PK, 13 unique, 17 FK, 69 CHECK; all validated |
| Policies | 35, confined to proposed research roles |
| Restricted roles | All three exist, NOLOGIN/NOBYPASSRLS/non-superuser |
| Browser access | All 96 privilege checks denied; no browser schema USAGE or role membership |
| Identity separation | Identity reader SELECT only; research reader/ingest denied identity access |
| Security advisor | No lints returned |

postgres has pre-existing login/admin powers and memberships in the created roles; no new login was
provisioned. FORCE RLS does not constrain BYPASSRLS/admin roles. Session IDs/GUCs remain correlation/trusted
server context rather than authentication. Centralized uploads stay disabled; no ingestion endpoint exists.
No student or synthetic rows were used. These are catalog checks, not record-based ingestion tests.

Preflight hashes, exact error, all twelve table names and complete verification scope appear in
[setup report](SUPABASE_SETUP_REPORT.md). Raw evidence is in supabase-hosted-application-evidence.json and
supabase-hosted-verification-evidence.json. Both migration source files and schema v1 remain unchanged.

## Unchanged environment and remaining limits

Prior read-only inspection confirmed managed Auth/Storage/Realtime/Vault objects and installed extensions:
plpgsql 1.0, pgcrypto 1.3, uuid-ossp 1.1, pg_stat_statements 1.11, supabase_vault 0.3.1. No extension was added.
Email signup was enabled with email auto-confirm disabled; anonymous/phone/external OAuth sign-in and SAML
were disabled. These settings were not changed. Full MFA/password protections, redirect/rate-limit settings,
effective API-exposed schemas, region and institutional approvals remain unverified/unresolved.

Existing local verification remains 28/28 tests, 80/80 gameplay checks, 22/22 export checks and successful
TypeScript/build, with two non-blocking Zod warnings. Those suites were not repeated for metadata and
report-only changes. No game deployment, collection activation, uploads or database credentials were created.

Next: separately review non-destructive history reconciliation for the access-design objects already present.
Do not replay either migration or assume failed application rolled back its SQL. Further remote writes were
stopped as requested. Secure server ingestion and research approval work follows reconciliation.
