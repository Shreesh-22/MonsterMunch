# Monster Munch City: organized Supabase workspace

Audit and organization completed October 20, 2026 (America/Chicago), in existing project **rkuwptrqfxgatnhyrnih**.

## Where to look first

Open [Supabase Table Editor](https://supabase.com/dashboard/project/rkuwptrqfxgatnhyrnih/editor). Select schema **public**, open the sidebar **Filter**, and select only **View**. You should see exactly these five research views:

1. `student_sessions` — start here: progress, timing and counts.
2. `training_lab_results` — original student labels, displayed clues and response times.
3. `knn_models_summary` — the actual labeled training dataset and KNN configuration.
4. `gameplay_decisions` — encounters, recorded predictions and ranked neighbors when available.
5. `final_game_results` — actual saved result counters, accuracy and research score.

The current Studio sidebar supports schema selection, name search, entity-type filtering and alphabetical/entity-type sorting. It does not provide arbitrary user-defined A–E folders or a database setting that permanently hides selected tables from a project administrator. View-only filtering is a UI preference, not a security control. Hosted UI versions can vary; use schema `public` plus search if your layout differs. This was checked against [Supabase's current Table Editor source](https://github.com/supabase/supabase/blob/master/apps/studio/components/layouts/TableEditorLayout/TableEditorMenu.tsx), not by changing your Dashboard settings.

For research fields first and technical IDs last, open [research_workspace.sql](../../supabase/queries/research_workspace.sql), paste one numbered SELECT into SQL Editor and run it. Save those five queries as your own SQL Editor snippets if desired. Every query retains full `session_id` as its last column. Use the short `session` label for visual scanning, full `session_id` for filters, joins and exports.


## What changed, and what did not

| Before | After |
|---|---|
| Five readable views, with technical session IDs near the front | Same five views and exact data contracts; supplied display queries put IDs last and select the most useful fields first |
| Sparse or technical object descriptions | A1–A5 primary-view descriptions; B original research storage; C identity; D leaderboard; E synchronization/security descriptions |
| View columns require looking up meanings | All 78 view columns now have plain-language database comments, including units, missingness and score caveats |
| No complete deletion-safety inventory | All objects and columns inventoried; active dependencies traced; removal candidates separated from approved removals |

The hosted migration **20261020213742 — research_workspace_comments** contains only COMMENT statements plus transaction control. Local file: `supabase/migrations/202610200002_research_workspace_comments.sql`. There are no DROP, ALTER, CREATE, GRANT, REVOKE, INSERT, UPDATE or DELETE operations against application objects in this migration. The migration service records its normal history entry.

No game mechanics, Training Lab, KNN algorithm, visuals, leaderboard, automatic synchronization, authorization or RLS policy changed. No new schema, table, view, dashboard or collection process was created. No gameplay test or new production research upload was performed. No game deployment was needed or triggered.

### Why view column order was preserved

PostgreSQL does not let CREATE OR REPLACE VIEW reorder existing column names/types. A straightforward rebuild to change that order would drop/recreate views, which this task prohibits. Renaming columns around that rule can change existing dependent queries' meaning, so that workaround was not used. Instead the read-only SELECTs provide the requested presentation order with IDs last, while the existing views stay fully compatible. [PostgreSQL view replacement rules](https://www.postgresql.org/docs/17/sql-createview.html).

Existing views already normalize Food/Not Food consistently, have no JSON columns, retain original timestamps/response precision and use NULL for missing measurements. Those semantics were preserved. The descriptions make clear that training correctness was not collected, display ordinals are not round/model-version identifiers, and research score is not arcade score.

## A–E workspace map

| Area | Schema | Objects | Use |
|---|---|---|---|
| A. Routine research | `public` | Five views above | Beginner-friendly inspection and exports; restricted reads remain in force |
| B. Original research | `mmc_research` | Eleven source tables | Exact observations/snapshots, relationships and reproducibility |
| C. Identity | `mmc_identity` | `session_identity` | Separately restricted potential identity mapping; uploads remain excluded |
| D. Leaderboard | `mmc_leaderboard` | `entries`, `rate_events` | Existing public pseudonymous ranking storage and private abuse limits |
| E. Internal security | `mmc_ingestion` | `capability_budgets` | Authorization, expiry, revocation and upload budgets; not research analysis |

`auth`, `storage`, `realtime`, `vault`, `extensions`, `graphql`, `graphql_public` and `supabase_migrations` are Supabase/platform infrastructure. Do not clean these up because they seem empty, technical or absent from game code. Selecting `public` keeps them out of your routine research workspace without removing them.

## All application tables: purpose and active evidence

| Table | Purpose / classification | Evidence and decision |
|---|---|---|
| `mmc_research.research_sessions` | Research lifecycle plus essential sync/security | Normalizer writes session fields; active sync RPC reads sequence/receipts; all children reference the ID. Keep. |
| `mmc_research.training_plans` | Essential research | `export.ts` preserves original plan/order/strategy; normalizer writes the table. Keep. |
| `mmc_research.training_responses` | Essential research | Actual labels, features, order/timing; used by exports, normalization and training view. Keep. |
| `mmc_research.knn_models` | Essential research/reproducibility | Actual examples/vectors/encoder; used by summary view, model exports and normalization. Keep. |
| `mmc_research.encounters` | Essential research | Item encounter lifecycle, optional outcomes; source for gameplay view and prediction FKs. Keep. |
| `mmc_research.prediction_explanations` | Essential research | Actual K/votes/input/explanation/evaluation; normalizer and gameplay view depend on it. Keep even while empty. |
| `mmc_research.prediction_neighbors` | Essential research | Exact ranked neighbors, labels, distances/vectors; normalizer and gameplay view depend on it. Keep even while empty. |
| `mmc_research.activity_events` | Essential research with technical ordering | Recorder/export produces behavior events; `source_sequence` preserves actual order; session summary counts events. Keep. |
| `mmc_research.session_results` | Research plus stored derived summaries | Historical outcome counters/accuracy/score; final-results view and before/after FKs depend on it. Keep. |
| `mmc_research.feedback_records` | Optional essential research | Recorder/export/normalizer and result FKs support real feedback when produced. Empty does not mean unused. Keep. |
| `mmc_research.retraining_events` | Optional essential research | Recorder/export/normalizer preserve before/after versions when provided. Keep. |
| `mmc_identity.session_identity` | Identity/privacy separation | Separate RLS/reader role; normalization explicitly rejects identity uploads. Deferred capability, not obsolete. Keep. |
| `mmc_leaderboard.entries` | Required preserved leaderboard data | Ranking and server-only submit RPCs read/write it; the browser calls the ranking RPC. Keep. |
| `mmc_leaderboard.rate_events` | Essential abuse prevention | Submission RPC enforces client/global request limits and expiry pruning. Keep. |
| `mmc_ingestion.capability_budgets` | Essential authorization/security | Active issuer/check/sync RPCs register and check grants, attempts, expiry and revocation. Keep. |

## Column audit and what to display

All **684 non-system table/view columns** were inspected: **167 application source columns**, **78 primary research-view columns**, and **439 Supabase-managed columns**. The full per-column classification and reference evidence is in [the column audit](audit/20261020_column_classification.json). The original definitions/relationships, all eight hosted views, 109 function catalog entries and all indexes are captured in [the database inventory](audit/20261020_database_inventory.json). No participant record values, Auth tokens or privileged credentials are in these artifacts.

Classification numbers follow the requested categories:

1. Essential research: observed labels/features/times, actual datasets, vectors, votes, neighbors, outcomes and optional future-supported observations.
2. Essential sync/security/platform: identifiers, foreign keys, capability/revocation/rate-limit fields, idempotency, ordering and Supabase-managed contracts.
3. Useful technical: missingness/provenance, lifecycle/animation details, internal display ordinals and required leaderboard operational fields.
4. Duplicated/derivable: presentation calculations and some stored summary values. Derivable does **not** mean safe to discard historical observations.
5. Completely unused: **none proven**. Literal code-reference absence, zero rows, zero index scans or untracked function calls do not establish this.

A shared-name search hit is not proof of a specific table dependency. Classification also used catalog FKs/constraints/view dependencies, full SQL function definitions, the normalizer, migration history and dynamic JSON row persistence. Platform columns are conservatively category 2 because service internals own their contracts, not because every field has an application reference.

### Recommended routine display

| View | Start with | Move out of routine analysis |
|---|---|---|
| `student_sessions` | session, status/stage, active seconds, training/encounter/prediction/result counts, timestamps | Full session ID last; detailed activity/feedback/model counts only when needed |
| `training_lab_results` | session, item, order, student label, response seconds/basis, five displayed clues | Full session ID last; correctness NULL placeholders are explanatory, not answer-key data |
| `knn_models_summary` | session, K, example counts/labels, feature names, vector dimensions | Full ID last; encoding version/display model number retained for matching/reproducibility |
| `gameplay_decisions` | session, item, prediction, ground truth, correctness, action/status, ranked neighbors | ID last; votes/K/timestamps/explanation can be added as analysis needs |
| `final_game_results` | session, prediction counts, accuracy, research score, confused items, completed time | ID last; display result number is not a game-round identifier |

Keep `id`/`session_id`, source relationship IDs, `field_status`, `schema_version`, receipt hashes/ledgers, `source_sequence`, encoder state, raw examples/vectors and detailed event JSON in original storage. They are hidden from the beginner queries, not deleted. Large JSON is often the exact historical evidence needed to reproduce a KNN decision. Normalized relations and full session IDs remain authoritative; a short label is not unique or authentication.

For every displayed column's definition, filtering and export instructions, use [the simplified data guide](SUPABASE_SIMPLIFIED_DATA_GUIDE.md).

## Relationship, index and function review

Application storage has **15 primary keys, 17 foreign keys, 14 unique constraints and 86 check constraints**, backed/supplemented by **47 indexes**. All were retained. In particular, composite `(id, session_id)` constraints can support session-bound child references; their resemblance to global-ID keys is not sufficient reason to remove them. Indexes for delivery keys, sequence ordering, neighbor ranks and leaderboard submissions enforce integrity or idempotency, not merely speed.

| Public function | Current role | Decision |
|---|---|---|
| `mmc_research_sync` | Active Edge Function checkpoint persistence and receipts | Essential; retain |
| `mmc_research_check_grant` | Active capability checking and attempt budget; also called inside sync | Essential; retain |
| `mmc_research_manage_grant` | Active issue/renew/revoke workflow | Essential; retain |
| `mmc_leaderboard_submit` | Active leaderboard Edge Function write path | Essential; retain |
| `mmc_leaderboard_top` | Active game ranking read | Essential; retain |
| `mmc_research_deliver` | Older finalized-bundle delivery, retained by historical migrations and compatibility tests | Review candidate only; retain now |
| `mmc_research_budget` | Older finalized-delivery budget mechanism, retained by historical migrations and tests | Review candidate only; retain now |

The hosted research Edge Function (version 7) and leaderboard submit function (version 5) are ACTIVE. The downloaded research entrypoint calls sync/check/manage; neither legacy function name occurs in its deployed bundle. The leaderboard bundle references its submit RPC. Source bundles were downloaded into an isolated temporary directory; no function was deployed. CLI source unbundling was incomplete, so the Management API bundle and recovered entrypoint were used for this audit; bundle hashes are recorded in the column-audit evidence. This establishes the current deployed path, not the absence of every possible external caller. Function statistics currently return no tracked rows, so no conclusion is drawn from that.

## Proposed removals: nothing approved for execution

**No object is scheduled for deletion.** These are future review candidates, not an executable cleanup migration:

| Candidate | Evidence / possible benefit | Why retained now |
|---|---|---|
| `mmc_research.training_plans_session_idx` | Nonunique btree on `session_id`; existing PK uses the same key. Catalog confirms this index is not constraint-backing. No active code names it. Strongest redundant-index candidate. | Preserve pending explicit removal approval, verified recovery prerequisites and planner/dependency review. Existing migrations create it. |
| `activity_events_session_idx`, `encounters_session_idx`, `encounters_session_item_idx`, `training_responses_session_idx` | Keys overlap leading columns of other full indexes. Could reduce maintenance/storage if redundant in real workloads. | Overlapping indexes can have different size/planner benefits. No workload benchmark was performed. Not proven obsolete. |
| `public.mmc_research_deliver(text,text,text,jsonb)` and `public.mmc_research_budget(text,timestamptz)` | Current deployed ingestion uses newer RPCs; potential legacy retirement. | Historical migrations, compatibility tests and potential external callers remain. Must approve ending compatibility and update tests/documentation in a future change. |
| Legacy delivery columns `delivery_key_hash`, `payload_hash` and `research_sessions_delivery_key_idx` | Current checkpoint path uses per-batch receipts instead. | Old deliver/store path still uses them; the active sync RPC also rejects client attempts to inject these system fields. Not removable independently. |

No research table, identity table, optional field, vector snapshot, RLS policy, restricted role or primary research view is a deletion candidate. No original migration is a deletion candidate. Definitions and candidate-index rollback DDL are captured in the inventory; no DROP statements have been prepared for automatic execution.

### Backup, rollback and approval boundary

For **this metadata-only change**, the original comments were backed up before applying it. [Metadata rollback](audit/20261020_workspace_comments_rollback.sql) restores those exact comments and was executed/reapplied successfully in disposable PostgreSQL. [SHA-256 manifest](audit/20261020_audit_sha256.json) verifies the audit and rollback files. This is a verified metadata backup, **not a full production-data backup**.

Before any later destructive change:

1. Freeze the exact proposed removal list; recheck callers, policies, FK/index dependencies, supported compatibility and migration-from-empty behavior.
2. Create an authorized encrypted full backup or verified platform recovery point, including schema/data/roles/grants as appropriate. Restore it in a disposable environment and verify counts/constraints/security. Do not assume the present catalog snapshot can restore student records.
3. Prepare a new forward migration (never rewrite historical migrations), exact recreate/rollback definitions, lock/availability plan, before/after fingerprints and abort conditions. Test that migration and rollback in isolation. Recreating an index restores its access path, not any dropped data.
4. Present the exact safe removals, test evidence, verified backup and rollback plan, then obtain your **explicit approval**. Until then, retain everything.

A full data restore test and destructive migration were intentionally not performed. There is no pending action that will delete something automatically after this task. Reordering/rebuilding views would also need separate review/approval if it requires DROP/CREATE.

## Remaining collection gaps

The existing hosted snapshot contains one incomplete session, ten training responses, one actual KNN model, four encounters and 54 activity events. Final results, predictions, neighbors, feedback and retraining have no hosted rows in that snapshot. Empty views reflect those observations; this task did not fabricate a completed round.

Training-time answer-key labels/correctness are not collected. The current game does not ask for separate student encounter predictions or feature priorities; those optional fields retain missingness status. Independent student feedback/correction and retraining UI remain unsupported by current gameplay. Names stay local and identity ingestion stays excluded. Research score is correct-count, distinct from arcade leaderboard points. Current authorization/consent requirements, including classroom restrictions, were not changed.

## Verification

- All 15 application tables have identical before/after row counts and full-row fingerprints, including research, identity, leaderboard and capability storage.
- All column definitions/order/defaults, object identities/grants/RLS options, view definitions, 270 non-system constraints, 188 non-system indexes, policies and seven application SQL function definitions are unchanged.
- All five views still use security-invoker/security-barrier behavior and retain their restricted ACLs. Anonymous HTTP reads return 401. No permission or policy was added to make navigation easier.
- Public leaderboard ranking read returns HTTP 200; no leaderboard score was submitted.
- Focused disposable PostgreSQL presentation test passed, covering metadata migration/rollback, row preservation, label/NULL/precision correctness and role/invoker isolation. No gameplay suite, synthetic hosted record or new live round was run.
- The original pre-existing local view migration/guide/test changes from the previous task were preserved. No backup directories or production game files changed.

Detailed results: [verification artifact](audit/20261020_cleanup_verification.json). For this task, authentication/tool access reused the existing Supabase Management API/CLI connection; the existing MCP configuration was not modified.

## Platform inventory appendix — retain, not routine research

These objects are category 2 (platform/security contracts). Only their metadata/definitions were inspected; no Auth, vault, storage or participant record contents were read. They were not modified.

- **auth:** `audit_log_entries`, `custom_oauth_providers`, `flow_state`, `identities`, `instances`, `mfa_amr_claims`, `mfa_challenges`, `mfa_factors`, `mfa_recovery_code_sets`, `mfa_recovery_codes`, `oauth_authorizations`, `oauth_client_states`, `oauth_clients`, `oauth_consents`, `one_time_tokens`, `refresh_tokens`, `saml_providers`, `saml_relay_states`, `schema_migrations`, `scim_tokens`, `scim_users`, `sessions`, `sso_domains`, `sso_providers`, `users`, `webauthn_challenges`, `webauthn_credentials`
- **extensions:** `pg_stat_statements` (view), `pg_stat_statements_info` (view)
- **graphql:** No table/view relations; function/extension namespace, not evidence of an obsolete schema.
- **graphql_public:** No table/view relations; function/extension namespace, not evidence of an obsolete schema.
- **realtime:** `messages` (partitioned table), `schema_migrations`, `subscription`
- **storage:** `buckets`, `buckets_analytics`, `buckets_vectors`, `migrations`, `objects`, `s3_multipart_uploads`, `s3_multipart_uploads_parts`, `vector_indexes`
- **supabase_migrations:** `schema_migrations`
- **vault:** `decrypted_secrets` (view), `secrets`
