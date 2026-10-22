# Production reporting implementation — 22 October 2026

**Deployed** to existing Supabase project `rkuwptrqfxgatnhyrnih`. Hosted migration `20261022215149`, name `research_reporting`, from [`202610220003_research_reporting.sql`](../../supabase/migrations/202610220003_research_reporting.sql). SQL SHA256: `5de1a5fd2627b2c70f8da804c9890b86ffc90961717237a44caecfa7b33978a5`. Applied at `2026-10-22T21:51:49Z` via the existing authenticated Supabase Management API migration endpoint, which records migration history. No manual history edits or original migration replay occurred.

A targeted follow-up, hosted migration `20261022220531` (`research_reporting_score_ambiguity`), adds the tested score-matching guard from [`202610220004_research_reporting_score_ambiguity.sql`](../../supabase/migrations/202610220004_research_reporting_score_ambiguity.sql). It preserves both report ACLs and original source security. If multiple results share the same timestamp, game points stay NULL rather than being assigned from an ambiguous event; complete result/event values and match counts remain available.

The change creates **four ordinary private security-invoker views** and **two private security-invoker read-only helpers** in the existing `mmc_identity` schema. It creates no table, schema, role, index, trigger, materialized copy or student interface. Game source, collection flags, Edge Function implementation, existing views, leaderboard and authorization behavior remain unchanged.

## Audit findings

[Machine-readable schema audit](audit/RESEARCH_REPORTING_SCHEMA_AUDIT_20261022.json) records actual hosted column types/nullability, 124 constraints, 39 existing indexes, 39 existing policies, and hashes of the seven relevant public function definitions/five view definitions. Hosted PostgreSQL supports security-invoker views (17.x). Metadata and live records were inspected before design; local migrations and producer/normalization code were reconciled with them.

| Original source | Keys / ordering / interpretation |
|---|---|
| mmc_research.research_sessions | Text `id` PK (modern adventures use UUID strings); stored start/end/active-time/status/source fields plus technical checkpoint receipts. Historical NULL origin/start/completion stays NULL. |
| mmc_identity.session_identity | `session_id` PK/FK → session, exact optional first/last names plus legacy nickname/status/reason/recorded_at. Identity access remains separate. |
| training_plans | `session_id` PK/FK; raw item-order array, strategy, start/end and completed status. Missing plan is not synthesized. |
| training_responses | `id` PK; `(session_id,presentation_order)` unique, zero-based order. Repeated item IDs are separate attempts; original labels/features/timing basis/timestamps preserved. Optional captured answer key/correctness/attempt may be NULL. |
| knn_models | `id` PK and session FK; actual K, encoding version, encoder, example/vector arrays. No creation time/version-number column. No inference of model chronology from IDs or encoding version. |
| encounters | `id` PK; same-session item/slot/time uniqueness. Four encounter timestamps, optional independent student prediction, monster prediction, category/correctness/features, action/outcome/status. Spawned does not mean predicted/completed. |
| prediction_explanations | `id` PK; nullable encounter FK is composite `(encounter_id,session_id)`. Actual vector/features/K/effective K/votes/explanation/correctness and recorded_at. No model FK. Historical predictions without an encounter link remain visible. |
| prediction_neighbors | `id` PK; composite `(explanation_id,session_id)` FK; unique explanation/rank and explanation/training-item pairs. Rank/distance/vector/training-order values remain original; rank then ID ordering. |
| activity_events | `id` PK; session FK, stored event timestamp/source sequence/screen/item/metadata/dedupe/status. Explicit metadata encounter references are contextual links, not FK constraints. Timestamp proximity alone is never a link. |
| session_results | `id` PK, session FK; multiple rows/session allowed. Original totals/correct/incorrect/accuracy/correct-count score/confused items/completion/status. All versions preserved; overview chooses timestamp/ID-ordered latest. |
| feedback_records | Session FK; optional same-session before/after result FKs, feedback type/time/rating/label/example/feature changes and missingness statuses. |
| retraining_events | Session FK; optional same-session result FKs, start/end, complete before/after model/result JSON snapshots and field statuses. |

All twelve sources retain full original rows in structured report fields. No source ID is regenerated, no measurements are backfilled, and no raw JSON is replaced with display-rounded values. No research/identity foreign key is inferred from a name. Existing global leaderboard storage and internal capability budget storage are outside the reporting data model and remain unchanged.

The five existing simplified views lack private identities and/or complete source IDs/raw fields, and the previous private summary SELECT lacks complete histories. They were evaluated as a design basis, preserved intact, and not repurposed to expose names. The four requested report interfaces add the missing grain/completeness while physically sharing the same sources. The older SQL queries remain compatible.

## Architecture and accuracy

- `mmc_identity.research_session_overview`: independent per-session training/encounter/prediction/model/result aggregates; one identity left join. One row/session, incomplete and unidentified sessions included. Known training correctness determines its accuracy denominator. Prediction accuracy counts explanation observations, not unpredicted encounters. Percentages use 0–100. Wall/active duration and final result/session-wide metrics stay distinct.
- `mmc_identity.research_session_details`: overview plus independently aggregated training, canonical models, encounters, all predictions, activity, results, feedback and retraining. Complete `source` records preserve every column. Session metadata, identity, plan and raw optional arrays retain their original data. No many-to-many aggregate join can multiply observations.
- `mmc_identity.research_training_answers`: one row per response; original order/source IDs, 1-based display sequence, source/display labels, correctness, unrounded timing/basis, attempt, timestamps, raw features/source. Model relevance is explicitly unrecorded.
- `mmc_identity.research_gameplay_encounters`: one row per encounter. All explicit prediction/neighbor records nested; scalar votes only when exactly one prediction exists. Encounter-level recorded fields remain distinct from prediction-explanation fields. Explicit same-session `ui_action.metadata.encounterId` links only; attempts do not become classification decisions.
- `research_item_name(text)` is an immutable presentation-only catalog snapshot (74 display names). It supplies no ground truth and does not update a measurement. Unknown IDs remain visible. Function comment records catalog SHA256.
- `research_prediction_json(prediction_explanations)` is STABLE, SECURITY INVOKER and reads only same-session FK-linked ranked neighbors. It never recomputes a prediction/distance or guesses a model.

Model timestamps/versions/explicit prediction references are absent from the source. NULL/unrecorded annotations and stable source-ID ordering state that limit plainly. Retraining snapshots are retained separately, not relabeled as canonical model rows. Original timestamp instants/precision survive; the database never preserved the browser's original timestamp spelling/offset, and reports do not pretend otherwise. Active time can include screens after completion; it is not clamped to wall duration. Training timing bases should be separated for statistically comparable analyses.

## Access verification

All four views use `security_invoker=true` and `security_barrier=true`. New view SELECT/helper EXECUTE is granted only to the existing identity-reader group; underlying research reads still require the separate research-reader permission. No existing base-table or schema privileges, RLS policies, role memberships or public function ACLs were changed. Helpers are invoker functions with an empty search path; they grant no authority through a definer role.

Hosted checks rejected all **24** report reads attempted as anon, authenticated, service_role, research-reader-only, identity-reader-only and ingestion roles. The disposable test proves an already-combined researcher role reads reports but cannot delete source data. SQL Editor's existing postgres role can read them. Private helper execution is intentionally unavailable to the generic Management API read-only role; verification used postgres within an explicit PostgreSQL `BEGIN READ ONLY ... ROLLBACK` transaction. This changes neither MCP configuration nor database grants.

HTTP reads of each named report through public REST returned 404; requests attempting the private `mmc_identity` profile returned 406 (schema not exposed). Game HTTP and pseudonym leaderboard reads returned 200. All 12 source tables still have enabled and forced RLS. No names were made available to anonymous APIs, the game API or leaderboard. No service-role credentials were exposed. Full name-bearing backups/exports remain outside Git in a protected researcher directory.

## Validation and preservation

- **8 focused automated tests passed** across the new reporting suite, automatic enrollment/security, previous private summary and existing views. TypeScript and production build passed; only existing nonblocking Rollup annotation warnings remain.
- New adversarial fixture checks cover repeated answers, NULL correctness/identity/optionals, incomplete sessions, timestamp ties, unknown items, multiple models/results/predictions/neighbors, an unassociated prediction, explicit versus nearby/unrelated controls, cross-session references, raw field/value precision, distinct scores, deterministic IDs/order and newly inserted sessions without REFRESH.
- The actual existing authorized checkpoint RPC synchronized successive snapshots while reports were read, then replayed each delivery without duplication, in disposable PostgreSQL. No browser storage was touched.
- A protected hosted snapshot containing **446 source rows across six sessions** restored into disposable PostgreSQL and produced matching complete raw histories. This replay preceded the later deployment backup, which grew as real ingestion continued.
- A checksum-verified protected pre-deployment backup contained **510 source rows** and also restored/verified successfully in disposable PostgreSQL. All 510 baseline rows remained present afterward. All 499 immutable-or-historical baseline rows matched exactly; the five older historical/engineering sessions remained unchanged. Mutable live-session rows updated normally through continuing ingestion. No reporting migration statement inserts, updates or deletes a source row.
- All **20 hosted SQL conservation/security checks passed**, then passed again while live uploads continued. Checks compare entire raw JSONB records and source IDs, not only row counts; every source response/model/encounter/prediction/neighbor/activity/result/feedback/retraining row is preserved.
- Existing policies, source ACLs, original five view definitions/options/ACLs and public ingestion/leaderboard functions were compared before/after and match exactly.
- Four engineering-session CSV exports round-tripped with a standards-compliant CSV parser; every nested JSON field reparsed without loss. Multiline text, commas, quotes, Unicode and full raw source fields were checked. No participant export or backup is published in Git.
- A normal-enrollment production session advanced its upload sequence after reporting deployment and new encounters/predictions appeared during report queries. This was an existing live session, not agent-generated research data. No new game was started, local storage edited or records fabricated/deleted. The ordinary views reflected newly committed data; there is no manual database refresh step.

Run [`research_reporting_verification.sql`](../../supabase/tests/research_reporting_verification.sql) in the authorized SQL Editor for reproducible read-only conservation/security checks. [Deployment/verification evidence](audit/RESEARCH_REPORTING_VERIFICATION_20261022.json) contains no participant names or UUIDs.

## Query plans and performance

Hosted `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` measurements, at 6 sessions, 54 responses and 34 encounter report rows:

| Report | All rows execution (ms) | One engineering session execution (ms) |
|---|---:|---:|
| Overview | 1.985 | 0.971 |
| Details | 59.160 | 9.409 |
| Training answers | 3.379 | 0.902 |
| Gameplay encounters | 18.434 | 3.178 |

These are individual server measurements, excluding network/UI rendering; cache/load and concurrent uploads vary. Plans use existing relational indexes or sensible small-table scans. Existing indexes already cover session/order/encounter/prediction-neighbor relationships. No extra index is justified at this volume. Large JSON reports should be filtered by full UUID; use the overview for routine all-session browsing. This is not a large-cohort load-test claim. Reports compute only when queried, so ingestion incurs no reporting trigger or duplicated-session write cost.

## Use and deployment status

Open [the guide](SUPABASE_RESEARCH_REPORTING_GUIDE.md), [workspace SQL](../../supabase/queries/research_reporting_workspace.sql) and [complete engineering summary example](RESEARCH_REPORTING_ENGINEERING_EXAMPLE.md). Reports are active in the hosted database now. No new project, recording behavior, browser authorization flow, data cleanup, reset or student-facing step was introduced. No frontend or Edge Function code change was necessary for deployment. Dataset eligibility remains governed by the team's existing in-person process; technical source markers never assert consent.
