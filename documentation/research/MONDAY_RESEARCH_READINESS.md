# Monday research readiness — 22 October 2026

Normal student workflow: **enter first/last name → Play → finish** at https://monster-munch-six.vercel.app/. Automatic uploads remain enabled. No student login, research controls, collection period or upload button is required. The research team handles participation/consent in person.

## Review names and results in Supabase

1. Open the existing project: https://supabase.com/dashboard/project/rkuwptrqfxgatnhyrnih/sql/new
2. In **SQL Editor**, create a private query named **Student names and results**.
3. Paste the complete contents of [`researcher_student_results.sql`](../../supabase/queries/researcher_student_results.sql), then run it using your authorized project database access. This is a read-only SELECT; do not paste it into a migration or change API grants.
4. Each row shows exact first/last names, full session UUID, start time, completion status, training answers, recorded-correctness count, correct training answers, training accuracy, encounter count, correct gameplay predictions, research score, game points, latest final completion time and data origin.
5. To filter a session, replace `NULL::text AS session_uuid` near the top with `'FULL-SESSION-UUID'::text AS session_uuid`. For participant-only rows, change the second filter to `'participant'::text AS data_origin`. Keep both NULL to include tests and unclassified sessions. Names are not unique identifiers.
6. Export the query results using the SQL Editor results panel's CSV export/download control. Save the CSV only in researcher-controlled storage; it contains names. Save the SQL query privately, not as a shared/public snippet. Dashboard access is for researchers, not students.

The query returns one row per session. It includes incomplete sessions and sessions without an identity mapping. Counts cover the session's complete recorded history, including repeated training answers. Training accuracy is correct answers / answers with recorded correctness; missing historical answer keys are excluded from that denominator and explicitly counted. With no recorded correctness, accuracy stays NULL. Encounter count includes unresolved/spawned encounters. Correct gameplay predictions are actual saved KNN prediction correctness, not independent student answers. Research score, game points and final time come from the latest recorded round; `latest_result_number` makes replays explicit. Counts are session-wide, while scores describe that latest round. Uncollected names, scores or completion times remain NULL.

No named public view is created. The query joins the existing restricted `mmc_identity.session_identity`, `mmc_research` tables and existing restricted results view. It requires BOTH identity-reader and research-reader permissions (or the existing authorized SQL Editor role). Ordinary anonymous/authenticated APIs, research-only readers and identity-only readers cannot run the joined report. No private data is exposed through the game API or leaderboard; no permissions or RLS policies are changed.

The existing Table Editor research workspace remains `public.student_sessions`, `training_lab_results`, `knn_models_summary`, `gameplay_decisions`, and `final_game_results`. Filter those by full `session_id` for detailed analysis. Those five views intentionally exclude names.

## Shared computers and interrupted adventures

Play always starts a new random UUID, even for identical names. Old saves are neither overwritten nor deleted. Completed saves are not recovery choices. A matching incomplete save exposes only a collapsed **Recover an interrupted adventure** option. The researcher must expand it, select the exact dated/checkpointed full UUID, then click **Recover Selected Adventure**. No match is preselected, even when only one exists. Changing names or returning to the menu collapses recovery and clears the selection. There is no login, password or authorization ceremony.

Recovery is an intentional local-device convenience, not identity authentication or an access-control boundary. Researchers should supervise shared computers and confirm the UUID before recovery. Do not delete local storage to prepare the next student: enter their names and click Play. Local browser profiles and exports can contain names and must stay researcher-controlled.

## Verification

**Passed:** 87 focused automated test cases (including private summary cardinality/missingness/latest-score/security checks), 22 isolated browser checks, TypeScript and production build. The existing nonblocking Rollup annotation warning remains; no build errors. Two additional fresh-browser production rounds completed naturally, with four/six Training Lab answers and the unchanged five-minute game clock. The same browser handled consecutive students without Auth or research setup. One deliberately failed upload queued locally and recovered automatically. Two identical deliveries were replayed successfully; final hosted counts prove no duplicates.

Names, UUIDs, training labels/order/correctness/attempts/timing/features, actual KNN examples/vectors/K, encounters, predictions/votes/neighbors/distances, activity and final scores/timestamps matched the actual browser records. Both sessions acknowledged identity and final delivery with no pending queue. All five views contain the expected rows. Research/identity RLS remains forced on all 12 tables; browser private-table grants are zero. Anonymous reads of every research view returned 401; public pseudonym leaderboard reads returned 200.

The two new production sessions are `d93aef51-4f06-4c75-9ed4-228cfb94680f` and `e8790b75-c5e1-40bb-a6c6-c2c11fdea8ba`, clearly named Verification Readiness One/Two and marked `automated-verification`. Each saved one private identity, one research session, one plan, one model, five encounters, one prediction, three neighbors, 45 activity events and one final result. Their training response counts are four/six; game points are 100/100 and research score is 1/1. These are controlled engineering actions through the live game, not fabricated SQL or observations of students. A navigation shortcut positioned the test player near an item; clocks and KNN computations ran normally. Engineering leaderboard writes were intentionally intercepted; public ranking reads and focused leaderboard tests passed. This does not claim a new production leaderboard write.

The complete rounds ran application commit `ddf81d1`, Vercel deployment `dpl_HwY9jV2k8bmR7foo45fVMeGLbHv2`. The final presentation-only selector-width fix is `2957955`, deployment `dpl_b7RWxeY7Sip8VYQLc3vKpmX15nyk`, READY; it changes no recording/upload behavior and passed the 22-case local browser verification and build. The existing ingestion Edge Function remains version 11 ACTIVE; no backend deployment or migration was needed.

[Hosted field-by-field verification](audit/MONDAY_PRODUCTION_VERIFICATION_20261022.json), [private API read checks](audit/MONDAY_PRIVATE_READ_CHECKS_20261022.json), [production results screenshot](../screenshots/mmc-monday-production/results-2.png), [local synthetic recovery-menu screenshot](../screenshots/monday-readiness/recovery-selection.png).

Supabase MCP still reports an OAuth refresh error; the existing authenticated CLI Management API verified the correct ACTIVE_HEALTHY project and performed read-only inspection. Its read-only MCP configuration was not changed. No credentials were printed. This tooling issue did not block hosted verification. No hosted schemas, policies, grants or existing records were modified by this task; original-row fingerprints matched. No student browser profile or historical local storage was deleted. Gameplay durations (20-second training / five-minute game), 74-item catalog, K=3, scoring, KNN visuals and leaderboard remain unchanged. Only recovery selection/presentation and researcher documentation/query were changed; no backend rebuild or database migration is required.

## Test data and cleanup

See [the cleanup plan](MONDAY_TEST_DATA_CLEANUP_PLAN.md). No hosted data, browser storage, tables, policies or views are deleted by this task. Explicit approval of the exact UUIDs, a verified protected backup and a re-upload prevention plan are required before any later cleanup.

## Remaining items before Monday

No known blocking collection issue remains in the tested path. Keep researcher-provided computers and name-bearing exports under the team's control, and continue the agreed in-person participation process. Public fresh-browser write enrollment does not independently establish real-world consent or verify names. Recovery selection is an accident-prevention measure, not authentication. Unsupported feedback/retraining or other optional values are not invented. Test cleanup is optional and awaits explicit approval, verified backup and scoped anti-reupload checks; until then, exclude engineering and NULL-source sessions from participant analysis using the documented source filter. No new activation requirement is introduced.

The full four-view researcher reporting workspace is now deployed; see [the reporting guide](SUPABASE_RESEARCH_REPORTING_GUIDE.md) for named overviews, complete structured histories and item-level exports. The earlier private summary query remains compatible.
