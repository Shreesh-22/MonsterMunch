# Supabase setup and migration-history reconciliation — completed

Verified for project **rkuwptrqfxgatnhyrnih**, 2026-10-15 (America/Chicago).

## Final result

The targeted official CLI history repair succeeded. Both research migrations now appear in hosted history:

| Version | Name | Status |
| --- | --- | --- |
| 20261016025536 | research_foundation | Existing entry preserved |
| 20261016025537 | research_access_design | Marked applied using official CLI repair |

All twelve research tables and their security metadata remain unchanged. Neither migration's SQL was
executed again. No manual INSERT/UPDATE/DELETE against migration history was used. MCP remained
read_only=true throughout this reconciliation and both live read-only settings are still on.

## Original collision and earlier blocked attempt

The original foundation migration succeeded, but the next apply_migration call tried to reuse version
20261016025536 and failed with SQLSTATE 23505 on schema_migrations_pkey. Its access-design roles, grants
and policies nevertheless persisted. Before reconciliation, history contained only foundation.

An earlier official CLI login attempt exited 1; work stopped as instructed. The user subsequently completed
`npx --yes supabase@2.121.0 login` successfully in their own Terminal and explicitly requested resumption.
No alternate write method or credential extraction was used to resolve that blocker.

## Authorized CLI execution

- Official CLI 2.121.0 authentication was verified through a successful read-only projects list. The target
  project was present and ACTIVE_HEALTHY; returned ref and database host matched rkuwptrqfxgatnhyrnih.
- MCP independently returned https://rkuwptrqfxgatnhyrnih.supabase.co.
- Target version 20261016025537 was rechecked unused immediately before repair.
- The existing isolated workspace was reused:
  /var/folders/yz/t03vrgd957nf_zw2ngb229xr0000gn/T/mmc-history-repair-138j90ii.
- The temporary file supabase/migrations/20261016025537_research_access_design.sql was hash-verified again.
  Its bytes match the original access-design file. No original migration was renamed or modified.
- The official link command succeeded with exit 0, and the workspace's stored project-ref was checked:
  `npx --yes supabase@2.121.0 --workdir "$mmc_repair_dir" link --project-ref rkuwptrqfxgatnhyrnih`.
- The single authorized write command then succeeded with exit 0:

```sh
npx --yes supabase@2.121.0 --workdir "$mmc_repair_dir" \
  migration repair 20261016025537 --status applied --linked
```

Official CLI response:

```json
{"versions":["20261016025537"],"status":"applied","repairAll":false,"message":"Migration history repaired"}
```

The CLI reported its normal login-role initialization/connection steps. No custom research login or research
role membership was provisioned; the three research-role definitions/memberships are unchanged. No passwords,
access tokens or other authentication credentials were read, exposed or logged by the assistant. Command
outputs were captured without debug logging and credential/connection-string patterns were redacted.

This follows Supabase's [migration repair procedure](https://supabase.com/docs/reference/cli/supabase-migration-repair):
record an already-present change in history without executing its migration SQL. The stored access-design
name is research_access_design, with 46 parsed statements retained as metadata. Normalized stored SQL
metadata matches the approved source file. Storing statements is not execution of those statements.

## Hosted before/after verification

Read-only MCP checks confirmed exactly the two expected history entries and no unexpected entry. The entire
foundation-row metadata fingerprint remained 45b7c80f154c247a087142ad21a95344 before and after (MD5 of its
PostgreSQL JSONB serialization, used for equality comparison). The foundation entry was not rewritten.

All nine queries from supabase/tests/hosted_verification.sql were executed separately immediately before
and after repair. Their parsed results match exactly:

| Check | Verified unchanged result |
| --- | --- |
| Schemas | mmc_research and mmc_identity |
| Tables | All 12 expected tables |
| RLS | Enabled and forced on all 12 |
| Indexes | 37 |
| Constraints | 12 primary keys, 13 unique, 17 foreign keys, 69 CHECK; all validated |
| Policies | 35, with identical definitions and role/session predicates |
| Research roles | 3; NOLOGIN, NOBYPASSRLS, non-superuser |
| Memberships | Existing postgres administration memberships only; no browser membership |
| Browser privileges | All 96 anon/authenticated SELECT/INSERT/UPDATE/DELETE checks denied |
| Identity | Identity-reader SELECT only; research-reader/ingest identity access denied |

Both original hashes remain:

| Original file | SHA-256 |
| --- | --- |
| 202610150001_research_foundation.sql | 290379f48a40c642d04620ba9a9d7a480047caf7c8005c3e68fb7238dd7a7464 |
| 202610150002_research_access_design.sql | ee9e83c894013a2ae4b532a7cff3a41bf89af8aa29cf4b177022f50c70be8114 |

Live final MCP role: supabase_read_only_user. transaction_read_only=on and
 default_transaction_read_only=on; the existing connection URL still contains read_only=true.
No participant or synthetic records were read or written. These are catalog/permission checks, not
end-to-end ingestion tests. No application tests were rerun for this metadata/report-only operation;
`git diff --check` passed.

## Tables present in the hosted project

mmc_identity.session_identity; mmc_research.research_sessions, activity_events, training_plans,
training_responses, knn_models, encounters, prediction_explanations, prediction_neighbors, session_results,
feedback_records and retraining_events. In the Supabase Table Editor, select the private schema to view
these objects; do not add browser grants or expose private schemas merely for dashboard viewing.

## Remaining work outside this repair

The missing hosted history entry is reconciled. Original local prefixes 202610150001/202610150002 still
differ from hosted versions 20261016025536/20261016025537. The original workspace is therefore not ready
for ordinary `db push`; a future explicitly approved mapping/baseline workflow is separate work. Do not
replay migrations to address that naming difference.

Secure server ingestion remains unimplemented and disabled; no collection, credentials in frontend code,
upload worker or game deployment was activated. Research/privacy/consent, identity/retention/erasure,
provider/region approval, full nonsecret Auth/API review and authorization/idempotency/outbox testing remain
prerequisites before collection. Reconciliation approval does not authorize any of that future work.

No research table, schema, role, grant or policy was modified, dropped or recreated. No student-data upload,
collection activation, synthetic fixture, game deployment or git push occurred. Only the approved migration
history repair and local temporary linking/report updates were performed.
