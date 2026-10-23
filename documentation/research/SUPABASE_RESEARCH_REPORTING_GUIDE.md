# Research reporting — private Supabase workspace

The production reports are in the existing **mmc_identity** schema of project **rkuwptrqfxgatnhyrnih**. They contain names and are for authorized researchers only. No game login or research controls were added. Student flow stays **enter name → Play → automatic upload**.

## Names first: open the consolidated student report

For a readable names-first result grid, run [named_student_research_report.sql](../../supabase/queries/named_student_research_report.sql) in this project’s SQL Editor and save it privately as **Student names and research results**. It combines the existing private overview and details views by the exact session UUID, with first/last/full name first, readable Training Lab answers and gameplay/KNN decisions, accuracy, scores and completion. It creates no tables or views and changes no permissions. The public `student_sessions` view intentionally has no names.

## Open the reports

1. Open [this project's SQL Editor](https://supabase.com/dashboard/project/rkuwptrqfxgatnhyrnih/sql/new).
2. Use the existing authorized **postgres** SQL Editor role, or a database role already holding **both** `mmc_identity_reader` and `mmc_research_reader`. Do not grant these roles to browsers, students, `anon`, or `authenticated`.
3. Run `SELECT * FROM mmc_identity.research_session_overview ORDER BY session_started_at DESC NULLS LAST, session_id;`.
4. Save that query privately as **Research session overview**. Create another private saved query for `SELECT * FROM mmc_identity.research_session_details WHERE session_id='FULL-UUID';`.
5. Open [the ready-to-use workspace queries](../../supabase/queries/research_reporting_workspace.sql) for name searches, UUID searches, training rows, encounters, ranked neighbors and complete JSON export. Run one numbered SELECT at a time and replace the placeholder values.

If Table Editor exposes the `mmc_identity` schema selector, the four views are there; SQL Editor is the reliable way to locate them without changing exposed API schemas. Do not add `mmc_identity` to the public API or change grants to make the views easier to find. The existing five public-schema views are unchanged and continue to exclude names.

These are ordinary, nonmaterialized views. Each SELECT reads current committed records; there is **no database REFRESH operation**, sync button, reporting trigger or scheduled copy. Rerun the SQL Editor query to update its displayed result grid; the grid itself is not a live subscription.

## Choose a report

| View in mmc_identity | Grain | Use |
|---|---|---|
| research_session_overview | Exactly one row/session UUID | Names, dates/durations, status/source, training and prediction metrics, model information, latest recorded scores |
| research_session_details | Exactly one row/session UUID | Readable training/model/gameplay summaries plus complete structured history |
| research_training_answers | One row/actual response ID | Item-level statistics, repeated answers, original order, labels, correctness, response timing and complete source row |
| research_gameplay_encounters | One row/encounter ID | Ordered encounters, recorded categories/predictions, all linked predictions/neighbors, controls and timestamps |

Names are not unique. Name search can return multiple sessions; always filter/export/join using the full `session_id`. Missing identity stays NULL; the system never invents a name from research records or a pseudonym.

## Interpret overview metrics correctly

- `session_date_utc` uses UTC. `session_started_at` / `session_ended_at` are stored timestamps; `session_wall_duration_seconds` is their nonnegative difference only when both are available. `recorded_active_duration_seconds` is separately recorded cumulative foreground activity, including screens after the round; it can exceed duration measured up to the completion instant. Neither replaces the five-minute gameplay timer. Missing duration stays NULL.
- `total_training_attempts` counts all saved responses, including repeats. `unique_training_items` counts distinct recorded item IDs. Correct/incorrect training counts use **only stored non-NULL correctness**; `training_answers_with_correctness` is the denominator for `training_accuracy_pct`. Historical unknown answers never become incorrect. No known correctness means NULL percentage.
- `average_response_seconds` is the arithmetic mean of recorded response times across all attempts. At item level, `response_time_basis` distinguishes foreground-active from legacy wall-clock timing; group by that field when analysis needs comparable timing bases. Mean response time is not total Training Lab duration.
- `total_encounters` includes spawned/unresolved items. `encounters_with_predictions` counts distinct encounters with recorded encounter predictions or explicitly linked explanation rows. `total_prediction_records`, `correct_predictions`, `incorrect_predictions` and `knn_prediction_accuracy_pct` use explanation records, including historical unassociated predictions. An unpredicted encounter is never an incorrect prediction. Multiple predictions count as distinct prediction observations, not extra encounters.
- Percentage scale is **0–100**, not 0–1. Derived percentages retain numeric precision; format them to two decimals in a spreadsheet or with `round(training_accuracy_pct,2)` for display. Keep original exports for analysis. Do not average percentages across unequal denominators; use source counts.
- `model_k` is populated when all canonical saved models share K. `model_id` / `model_training_examples` are populated only for one saved model. Multiple model rows are signaled by `saved_model_count` and are all preserved in details. These fields do not pretend to identify a latest model or infer a prediction/model relationship.
- `research_correct_prediction_count` is the original schema-v1 correct-count score from the latest ordered result. `game_points` comes from its exactly timestamp-matched completion activity, only if one valid score event and exactly one result share that completion instant. Ambiguous event/result matches stay NULL and the matching counts/IDs remain visible in details. They are different scoring systems. With no recorded final result, scores/time remain NULL, even for incomplete sessions. If a replay is in progress, a prior recorded final result may still be present.
- Scores describe the latest stored result ordered by completion timestamp (NULL last), then source result ID as deterministic tie-breaker. Session-wide training/encounter/prediction counts are not silently restricted to that round. All result versions remain in `final_results_data`.
- `data_origin='automated-verification'` identifies engineering checks. NULL means historical/unclassified. `participant` identifies normal enrollment, **not independently verified consent**; reconcile eligibility with the team's in-person process. Historical data is never automatically relabeled.

## Read complete history

`research_session_details` keeps raw information separately from display text:

| Column | Contents |
|---|---|
| session_metadata / identity_data | Complete original session/private mapping rows, including optional/status and technical fields |
| session_summary | Overview metrics and their identities/status |
| training_plan_data | Complete original plan, or NULL when absent |
| training_lab_summary | Ordered multiline item/answer/correctness/time display; repeated attempts retained |
| training_lab_data | Every original response under `source`, plus display sequence/name/label annotations |
| knn_model_summary / knn_model_data | All canonical saved model rows with examples, original vectors, encoders and source IDs; display-name annotations remain separate |
| gameplay_summary / gameplay_data | Every encounter once, ordered by recorded encounter time then source ID; all explicitly linked predictions/controls nested |
| prediction_data | Canonical array of **every** prediction, including those without an encounter link; complete original source and ranked neighbors |
| activity_history_data | Every activity event, ordered by time, recorded source sequence when available, then source ID |
| final_results_data | Every original result, associated score-event IDs and unambiguous game points |
| feedback_data / retraining_data | Complete optional source records, including embedded before/after model/result snapshots |

All raw fields remain intact. JSONB preserves database numeric values and timestamp precision; textual timezone formatting reflects the SQL session. Use `SET TIME ZONE 'UTC';` before querying for consistent UTC serialization. The database stores instants, not the browser's original timestamp spelling/timezone offset. Only summary response-time text is rounded to two decimals; original `source.response_seconds`, vectors and distances are untouched.

The research envelope intentionally excludes names: its identity field-status can say uncollected while the separate private identity mapping is present. Use `identity_data` / the named report columns for that mapping, not an inferred name from the research envelope.

An empty array means no source rows were recorded, not proof that an event/behavior never occurred. NULL measurements remain NULL. The summary says **Not recorded**, never **Incorrect**, when correctness is missing. Training rows represent actual submitted responses; inspect the preserved plan and presentation activity for unanswered presentations. Future scheduled plan items are not invented as presented questions or fabricated answer rows. Two-digit display sequence expands naturally beyond 99 and does not replace original zero-based presentation order or source IDs.

Prediction/neighbors also appear nested inside their explicitly linked encounter for context. The separate `prediction_data` array is the canonical prediction history; do not add its length to nested copies or double-count controls also present in the complete activity array. Neighbors are ordered by their stored rank then source ID, without recomputation. Scalar encounter vote columns are NULL when multiple predictions exist; inspect `predictions_data` instead of arbitrarily choosing one. Encounter-level recorded prediction/correctness columns remain the encounter's own values; separately linked predictions can supply additional information.

Control events attach to an encounter only when both session UUID and explicit `metadata.encounterId` match. Same item or nearby time is never treated as a link. An attempted control is not necessarily a completed action or independent classification answer. Monster predictions are not student-selected answers.

## Known source limitations

Canonical model rows have **no creation timestamp, version number or prediction foreign key**. Reports retain every model in deterministic source-ID order and explicitly mark chronology/model references unrecorded. Encoding versions are not invented model versions. Retraining snapshots remain separately preserved; they are not assumed to be new canonical model rows. Training/model relevance is NULL without an explicit recorded link. The reporting task does not alter recording to backfill these gaps.

Items were recorded by ID, not display-name snapshot. Names come from a frozen 74-item catalog mapping whose SHA256 is documented on the private helper function. This is presentation metadata, not a historical observation or answer key. Unknown item IDs remain visible unchanged. No labels, features or correctness are filled from today's catalog.

## Export CSV / JSON

For a session spreadsheet, run the overview SELECT and use the SQL Editor results panel's CSV export/download control. For item analysis, export the training or encounter SELECT. For complete session history, export the details row or the workspace's `to_jsonb(d)` query. Remove result-row limits before exporting all sessions; a filtered single-session report is one complete row, not a truncated history.

CSV quotes/commas/newlines and nested JSON were round-trip tested with a standards-compliant CSV parser. Keep multiline cells quoted; parse JSON cells with a JSON parser after reading the CSV. Spreadsheet software can truncate large cells, round numeric identifiers/values or reinterpret dates/formulas; retain original exports and use a JSON-capable analysis tool for complete history. Do not treat a spreadsheet's abbreviated display as database truncation or resave it as the only copy.

Exports contain names and sensitive research data. Store them only in approved researcher-controlled storage. Save queries privately; do not publish query results, named reports, source JSON or credentials in public snippets or the leaderboard.

[Engineering example](RESEARCH_REPORTING_ENGINEERING_EXAMPLE.md) · [Implementation/audit/verification](SUPABASE_RESEARCH_REPORTING_IMPLEMENTATION.md)
