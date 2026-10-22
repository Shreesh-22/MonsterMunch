# Readable Monster Munch City research data

Verified October 20, 2026 (America/Chicago). Existing Supabase project: **rkuwptrqfxgatnhyrnih**.

## Start here

Open [your project's Table Editor](https://supabase.com/dashboard/project/rkuwptrqfxgatnhyrnih/editor), select the **public** schema, and search for the five view names below (use the Views filter if your Dashboard has one). Dashboard labels vary; the SQL Editor queries below are the reliable alternative. Refresh the editor if it was open when the views were created. These are ordinary live SQL views, not copied tables or materialized snapshots: a newly committed eligible upload is immediately available to queries, although an open Table Editor grid may need Refresh.

| View | One row represents | Original sources |
|---|---|---|
| `student_sessions` | A recorded session and counts of its saved records | `mmc_research.research_sessions` plus counts from training responses, models, encounters, predictions, activity, feedback, retraining and results |
| `training_lab_results` | A student's recorded training response | `mmc_research.training_responses` |
| `knn_models_summary` | An actual saved KNN model | `mmc_research.knn_models` |
| `gameplay_decisions` | A recorded encounter/prediction, including pending encounters | `mmc_research.encounters`, `prediction_explanations`, `prediction_neighbors` |
| `final_game_results` | A saved results record, including replay results | `mmc_research.session_results` |

All names below are columns, not new measurements. No student name or identity table is joined into any view. `session` is a readable label such as “Session abc123…”, generated from the stored ID. It is stable but can collide: **always filter/join/export using the full `session_id`**. It is not authentication. Hide the `session_id` column in the grid if desired, but retain it in exported datasets for reliable matching. Short labels are not a guarantee of anonymization.

## Every displayed column

### student_sessions

| Column | Meaning |
|---|---|
| `session`, `session_id` | Short presentation label and exact original session key. |
| `session_status` | Original `incomplete`/`completed` status; not consent or participation approval. |
| `current_stage` | Last recorded game checkpoint, such as `MAIN_GAME`. |
| `started_at`, `completed_at`, `last_saved_at` | Original timestamps. Missing start/end stays NULL. Start not recorded does not mean zero duration. |
| `recorded_active_seconds` | Original `active_ms` divided by 1000; prospective recorded activity, not guaranteed total wall-clock playtime. |
| `training_responses` | Count of saved response rows, not necessarily unique training items across all rounds. |
| `saved_knn_models` | Count of stored model snapshots. |
| `encountered_items` | Count of encounter records; repeated item encounters count separately. |
| `predictions` | Count of recorded prediction explanations. |
| `activity_events` | Count of recorded activity events; inspect original event rows for behavior and exact chronology. |
| `feedback_records`, `retraining_events`, `saved_results` | Counts of actual source rows, including zero. Zero does not manufacture an observation or prove a missing upload. |

### training_lab_results

| Column | Meaning |
|---|---|
| `session`, `session_id` | Common session label/key. |
| `training_item` | Original item ID, not a lookup against today's changing catalog. |
| `presentation_order` | Original zero-based order; the first response has order 0. |
| `student_selected_label` | Exact recorded class, displayed as `Food` or `Not Food`; original `non-food` means Not Food. Incorrect labels are never corrected. |
| `correct_label`, `answer_correct` | Captured training-time answer key and correctness for new responses from the October 21 update. Historical rows remain **NULL**; keys are never inferred from today's catalog or later encounters. Student answers are preserved separately. |
| `attempt` | Recorded attempt number for this item, when available; historical rows remain NULL. |
| `response_seconds` | Recorded response duration, preserving source precision. |
| `timing_basis` | `foreground-active` or historical `legacy-wall`. These measure different intervals and should be distinguished in analysis. |
| `smell`, `texture`, `softness`, `color`, `shape` | Actual `features_displayed` values split into readable columns. Missing clues remain NULL. Original JSON retains any additional keys. |
| `presented_at`, `responded_at` | Actual presentation and response timestamps. Their wall-clock difference need not equal foreground-active response time. |

### knn_models_summary

| Column | Meaning |
|---|---|
| `session`, `session_id` | Common session label/key. |
| `model_number` | Display ordinal sorted by source model ID within the session; **not** training time, round number or an authoritative version number. |
| `configured_k` | Actual model K. Effective voting K can be lower when fewer training examples exist. |
| `encoding_version` | Original feature encoding identifier required for reproducibility. |
| `training_examples` | Length of the actual stored training dataset. |
| `food_examples`, `not_food_examples` | Counts by the student's actual labels in that dataset. |
| `training_vectors` | Number of stored encoded vectors. |
| `vector_dimensions` | Length of the first stored vector, or NULL if none. It is not a substitute for inspecting every vector for reproducibility. |
| `categorical_features`, `numeric_features` | Sorted feature names from the stored encoder, not an invented feature-selection list. |
| `actual_training_labels` | Original model example order shown as `item: student label; …`. Original JSON contains exact examples, numeric values, encoding vocabularies/ranges and vectors. |

### gameplay_decisions

| Column | Meaning |
|---|---|
| `session`, `session_id` | Common session label/key. |
| `decision_number` | Presentation ordinal within the session; not a source ID or game-round identifier. |
| `item` | Recorded item ID. |
| `encountered_at`, `predicted_at`, `resolved_at` | Actual timestamps where collected; NULL otherwise. |
| `student_prediction` | Separately recorded student prediction if available. It is not the student's Training Lab label and is not replaced with the KNN result. |
| `knn_prediction` | Recorded prediction label (`Food`/`Not Food`), using the associated explanation or the encounter's recorded Munch prediction. Pending encounters remain NULL. |
| `correct_label` | Stored gameplay ground truth, from the associated prediction or encounter. `not_food` displays as Not Food. Not inferred from training labels. |
| `prediction_correct` | Recorded correctness (including false); missing stays NULL. |
| `monster_action` | Recorded eat/leave action, if present. |
| `encounter_status` | Original lifecycle state, such as spawned/completed; NULL for a historical prediction with no explicit encounter. |
| `configured_k`, `neighbors_used` | Recorded requested K and effective voting K from the prediction. |
| `food_votes`, `not_food_votes` | Actual votes from that prediction. |
| `saved_neighbors` | Count of persisted neighbor rows. Zero with no prediction means no recorded neighbors; it is not a fabricated empty KNN vote. |
| `nearest_neighbors` | Neighbor item, student's label and original numeric distance, in recorded rank order; no rounded/recomputed distances. NULL when absent. |
| `explanation` | Actual recorded explanation text. |

Join rules matter: only explicit `(encounter_id, session_id)` links join predictions to encounters. Unassociated historical predictions are included separately; no item/time guessing occurs. Multiple predictions for one encounter produce multiple decision rows. Thus this view's row count can exceed the encounter count without duplicating source data. Pending encounters remain visible. Neighbor vectors, tie status, animation details and association provenance remain available in the original tables.

### final_game_results

| Column | Meaning |
|---|---|
| `session`, `session_id` | Common session label/key. |
| `result_number` | Presentation order by completion timestamp/source result ID; not an inferred game-round number. |
| `training_examples`, `items_encountered`, `total_predictions` | Actual saved summary counts for that result. |
| `correct_predictions`, `incorrect_predictions` | Original correct/incorrect prediction counts. |
| `accuracy_percent` | Original stored percentage, 0–100. |
| `research_score` | Original schema-v1 score: correct-count semantics. **Not** the arcade +100/−50 leaderboard score. |
| `confused_items` | Number of item IDs in the stored confused-item list. |
| `confused_item_list` | Those actual IDs in original array order, as text. |
| `completed_at` | Recorded result completion time, if present. |

## Find a session, filter and export

Run with your authorized project Dashboard account in SQL Editor:

```sql
select * from public.student_sessions order by last_saved_at desc;
select * from public.training_lab_results
where session_id = 'REPLACE_WITH_SESSION_ID' order by presentation_order;
select * from public.knn_models_summary
where session_id = 'REPLACE_WITH_SESSION_ID' order by model_number;
select * from public.gameplay_decisions
where session_id = 'REPLACE_WITH_SESSION_ID' order by decision_number;
select * from public.final_game_results
where session_id = 'REPLACE_WITH_SESSION_ID' order by result_number;
```

Copy the **full** `session_id` from the sessions view. In Table Editor add an equals filter on `session_id` for the other views. Use the SQL result grid's CSV download/export action (or the Table Editor export action when available), verifying that the session filter and row limit are correct. SQL result grids may cap returned rows; raise the limit or use an authorized database client for a full export. Keep exports researcher-only under the approved retention/withdrawal policy. Existing in-game local CSV exports are unchanged. View exports are simplified analysis data, not a replacement for the full original dataset needed to reproduce KNN behavior.

For exact activity details without large metadata objects:

```sql
select occurred_at, source_sequence, event_type, screen, item_id,
       metadata->>'action' as action
from mmc_research.activity_events
where session_id = 'REPLACE_WITH_SESSION_ID'
order by source_sequence nulls last, occurred_at, id;
```

For original feature vectors, per-neighbor rank or complete snapshots, use the original schema and `SUPABASE_RESEARCH_INSPECTION.sql`. The views intentionally omit many forensic details.

## Security and access

These are **private researcher views located in `public` for discoverability**. Schema name does not grant data access. Every view sets `security_invoker=true` and `security_barrier=true`. PostgreSQL checks the caller's underlying privileges/RLS rather than borrowing the view owner's privileges. Explicit REVOKE removes ALL privileges from PUBLIC, anon, authenticated and service_role; only the existing NOLOGIN/NOBYPASSRLS `mmc_research_reader` role gets SELECT. No student/researcher browser role gets that database role. Existing authorized project administrators can inspect via SQL Editor; an in-game Supabase Auth account alone does not confer SQL read permission.

The source tables keep their original forced RLS, grants and policies. Views have no separate row policies of their own; a Dashboard badge about view RLS must not be interpreted as permission to grant browser reads. Do not add anon/authenticated view or base-table grants. Do not change views to security-definer, expose identity, or treat session IDs/short labels as authorization.

Official references: [Supabase views](https://supabase.com/docs/guides/database/views), [PostgreSQL security-invoker views](https://www.postgresql.org/docs/17/sql-createview.html).

## What is missing or intentionally hidden

- Training-time answer-key labels and training correctness are not collected. The view shows NULL rather than looking up potentially changed current catalog truth.
- Identity uploads remain excluded. No names, name matching or survey identity mapping are added. `mmc_identity.session_identity` remains separately restricted and empty in the verified snapshot.
- Actual predictions/results must exist before the corresponding view fields/rows appear. A pending encounter is not a prediction. The verified owner's existing session reached MAIN_GAME but is incomplete.
- There are no hosted prediction, neighbor, final-result, feedback or retraining rows in the verified snapshot. Empty views are accurate, not an instruction to generate synthetic records.
- Independent student ratings/corrections and retraining UI are not currently collected by the game. Optional source feedback/retraining support does not imply students supplied those fields.
- Recorded foreground time is not total elapsed time; schema-v1 activity is prospective. Missing historical measurements stay missing.
- Arcade leaderboard score differs from research correct-count score. This task does not change collection to create a new score measurement.

## Redundancy review: retain the source fields

No original column was deleted or deemed safe to remove in this task. Some values are mathematically derivable (accuracy from correct/total, score with current schema-v1 semantics) or repeated (labels/features in response/model/prediction snapshots). Their stored values preserve the historical event/model state and allow consistency checks. Response duration differs from timestamp subtraction when paused/backgrounded. Encoded vectors, neighbor vectors, encoder vocabularies/ranges and encoding versions are essential for exact reproduction. IDs, foreign keys, hashes, receipt ledgers and ordering fields are essential for relationships, reliable retries, replay and provenance. The views hide or summarize these without changing them.

## Complete original-column review

All **146 hosted columns** across the twelve research/identity tables were inspected. The groups below partition each table’s columns. “Internal” means hidden from routine presentation, not unnecessary or safe to delete. Structured research JSON can be large but carries essential original measurements. `field_status` records why an optional observation is missing.

### mmc_research.activity_events

Prospective behavior timeline. Event metadata stores event-specific observations; source_sequence disambiguates order.

- **Research values:** `event_type`, `occurred_at`, `screen`, `item_id`.
- **Relationships / synchronization / provenance:** `id`, `session_id`, `dedupe_key`, `source_sequence`.
- **Structured research JSON:** `metadata`.
- **Missingness JSON:** `field_status`.

### mmc_research.encounters

Encounter lifecycle, optional student prediction, Munch decision and available gameplay ground truth.

- **Research values:** `item_id`, `slot`, `encountered_at`, `noticed_at`, `inspected_at`, `resolved_at`, `student_prediction`, `student_prediction_status`, `munch_prediction`, `monster_action`, `ground_truth_label`, `correct`, `reaction_animation`, `animation_completed`, `completion_status`, `prediction_association`.
- **Relationships / synchronization / provenance:** `id`, `session_id`.
- **Structured research JSON:** `item_features`.
- **Missingness JSON:** `field_status`.

### mmc_research.feedback_records

Only actually supplied feedback/corrections/changes and before/after result links.

- **Research values:** `occurred_at`, `item_id`, `feedback_kind`, `rating`, `corrected_label`.
- **Relationships / synchronization / provenance:** `id`, `session_id`, `results_before_id`, `results_after_id`.
- **Structured research JSON:** `changed_examples`, `changed_features`.
- **Missingness JSON:** `field_status`.

### mmc_research.knn_models

Actual KNN training snapshots and encoding necessary for reproducibility.

- **Research values:** `k`, `feature_encoding_version`.
- **Relationships / synchronization / provenance:** `id`, `session_id`.
- **Structured research JSON:** `encoder`, `training_examples`, `training_vectors`.

### mmc_research.prediction_explanations

Actual model inputs, votes, explanations, outcomes and explicit encounter linkage.

- **Research values:** `item_id`, `k`, `effective_k`, `feature_encoding_version`, `predicted_label`, `food_votes`, `non_food_votes`, `tied`, `explanation`, `ground_truth_label`, `correct`, `animation_outcome`, `animation_completed`, `trained_item`, `recorded_at`.
- **Relationships / synchronization / provenance:** `id`, `session_id`, `encounter_id`.
- **Structured research JSON:** `item_features`, `numeric_features`, `feature_vector`.
- **Missingness JSON:** `field_status`.

### mmc_research.prediction_neighbors

Exact ranked neighbors, original training labels, numeric distances and encoded vectors.

- **Research values:** `rank`, `training_item_id`, `student_label`, `distance`, `training_order`.
- **Relationships / synchronization / provenance:** `id`, `session_id`, `explanation_id`.
- **Structured research JSON:** `feature_vector`.

### mmc_research.research_sessions

Session lifecycle, observed time and delivery state; screen totals/status maps remain in the source.

- **Research values:** `checkpoint`, `status`, `started_at`, `started_at_status`, `first_observed_at`, `last_saved_at`, `completed_at`, `active_ms`, `activity_coverage`.
- **Relationships / synchronization / provenance:** `id`, `schema_version`, `received_at`, `delivery_key_hash`, `payload_hash`, `sync_sequence`, `sync_receipts`, `last_received_at`.
- **Structured research JSON:** `screen_active_ms`.
- **Missingness JSON:** `field_status`.

### mmc_research.retraining_events

Only actual retraining lifecycle/model/result snapshots; no inferred retraining.

- **Research values:** `started_at`, `completed_at`.
- **Relationships / synchronization / provenance:** `id`, `session_id`, `results_before_id`, `results_after_id`.
- **Structured research JSON:** `model_before`, `model_after`, `results_before`, `results_after`.
- **Missingness JSON:** `field_status`.

### mmc_identity.session_identity

Separately restricted identity mapping. Never joined into the simplified views.

- **Research values:** `nickname`, `nickname_status`, `status_reason`.
- **Relationships / synchronization / provenance:** `session_id`.

### mmc_research.session_results

Historical result counters, accuracy, correct-count score and confused items.

- **Research values:** `training_examples`, `items_encountered`, `total_predictions`, `correct`, `incorrect`, `accuracy`, `score`, `completed_at`.
- **Relationships / synchronization / provenance:** `id`, `session_id`.
- **Structured research JSON:** `confused_item_ids`.
- **Missingness JSON:** `field_status`.

### mmc_research.training_plans

Actual selected training order, strategy and completion. No regenerated/randomized plan is substituted.

- **Research values:** `selection_strategy`, `started_at`, `completed_at`, `completed`.
- **Relationships / synchronization / provenance:** `session_id`.
- **Structured research JSON:** `item_order`.
- **Missingness JSON:** `field_status`.

### mmc_research.training_responses

Student labels, observed clues, order and timing. No training-time answer key exists.

- **Research values:** `item_id`, `presentation_order`, `student_label`, `presented_at`, `responded_at`, `response_seconds`, `response_time_basis`, `feature_priorities_status`.
- **Relationships / synchronization / provenance:** `id`, `session_id`.
- **Structured research JSON:** `features_displayed`, `feature_priorities`.
- **Missingness JSON:** `field_status`.


## Hosted verification results

Applied only the view migration through the existing authenticated Supabase Management API. The existing MCP connection still has its OAuth refresh error (`Failed to parse server response`); no server was reinstalled, duplicated or switched to write mode. The project's existing CLI authentication was reused without logging credentials. Official migration history records **20261020175619 — simplified_research_views**, corresponding to local `supabase/migrations/202610200001_simplified_research_views.sql`. Earlier migration versions and originals were not renamed, repaired or replayed.

| Check | Result |
|---|---|
| Source rows | Counts and ordered full-row hashes match before/after for all 12 original tables; no values deleted, changed or duplicated. |
| Original schema/security | All 146 original columns, source table grants/forced RLS, original policies and 117 constraints preserved. |
| Ingestion/leaderboard database functions | Definition hashes unchanged. No function, trigger, route, browser or Edge Function code changed. |
| View storage | Five ordinary views; no new table or stored copy of research records. |
| Presentation fidelity | Hosted training projection has zero mismatches in IDs/order/labels/timing/features; no JSON columns in any view. |
| Hosted row counts | student_sessions 1; training_lab_results 10; knn_models_summary 1; gameplay_decisions 4; final_game_results 0. |
| API reads | All five anonymous HTTP view reads rejected (401). |
| SQL reads | Actual SELECT under anon and authenticated rejected for every view, tested in explicit READ ONLY transactions; no grants added for testing. |
| Restricted reader | Positive reader/RLS access and identity isolation tested in disposable PostgreSQL. Hosted inspection used the existing authorized management inspection role; no new researcher identities/memberships were provisioned. |
| Existing leaderboard | Public ranking RPC returned HTTP 200. No score submissions were made. |
| Focused local tests | Seven passed: presentation security/value/cardinality/source-preservation test and six ingestion/synchronization tests with the view migration included. Full synthetic checkpoint, offline/retry, receipts, duplicate prevention and replay scenarios run only in disposable PostgreSQL. |

Supabase security advisor reports no new view-security warning. It currently reports the existing deny-all capability-table INFO, two leaderboard security-definer RPC warnings, and an Auth leaked-password-protection warning. These unrelated settings/RPCs were not altered by this presentation task.

**Automatic uploads are unchanged and the post-view ingestion tests pass.** Existing server configuration was verified: collection and issuance are enabled, with administrator-self-test-only enforcement still enabled. No new real production round or synthetic hosted research upload was performed for this task. The already-hosted owner's partial gameplay proves session/training/model/encounter/activity ingestion; it does not prove a new completed round or hosted prediction/neighbor/result delivery. A complete authorized real round is still needed for that final live confirmation. Existing classroom eligibility/consent restrictions remain in force. Creating these views does not activate collection for additional players.

To repeat the focused checks locally:

```sh
cd web3d
node --test tests/research-views.test.mjs tests/research-sync.test.mjs
```

No game deployment is needed for database views. The game, backups, leaderboard and frontend assets were not changed or deployed.
