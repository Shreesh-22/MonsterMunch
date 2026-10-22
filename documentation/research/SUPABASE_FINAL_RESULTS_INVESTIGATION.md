# Missing final results investigation

October 20, 2026 (America/Chicago). Existing project: **rkuwptrqfxgatnhyrnih**. Production inspection was read-only; no records, grants, policies, migrations, flags or functions changed.

## Finding

`public.final_game_results` is empty because `mmc_research.session_results` is empty. The view definition is an ordinary projection of that source; this is not a view refresh or filtering issue.

The only hosted session is `incomplete`, checkpoint `MAIN_GAME`, `completed_at IS NULL`. It has eight committed synchronization receipts, no predictions, no results and no `session_completed`, `results_viewed` or `challenge_ended` events. Its four encounters are all `spawned`, with none resolved. The latest uploaded sequence of events ends with `tutorial_skipped`, leaving MAIN_GAME and entering PAUSED. Last server receipt: **2026-10-19 21:30:38.906325 UTC**. The currently registered grant is expired; no live grant was present at inspection.

Thus the latest hosted snapshot is an unfinished/paused round, not a completed round missing only its results. Successful earlier checkpoints establish partial live ingestion. They do **not** prove whether any later local-only completion or failed request exists: this task did not inspect the user's actual browser storage or pending outbox. A completion after the last receipt cannot be ruled out from database metadata alone. No unsupported claim is made that the user never finished playing.

## Trace through the actual implementation

| Stage | Existing implementation | Result |
|---|---|---|
| Game end | `ChallengeController.end()` invokes `onEnd`; `ItemIntegration` wires it to `finishGame()`. Timeout waits for an in-flight decision/review to finish. Ended saved challenges also recover through `finishGame()` on resume. | Completion callback is wired for timeout and all-items endings. Paused/hidden/tutorial time does not finish the challenge. |
| Persist completion | `ItemIntegration.finishGame()` calls `endChallenge()`, then `ItemSessionStore.completeGameplay()`, then `Application.showGameResults()`. | No separate upload or export button. |
| Local storage | `completeGameplay()` writes `gameplayCompletedAt` and final accuracy into `mmc.items.v1` before recording `session_completed`; the results checkpoint saves through the session repository. | Completion/result inputs are local-first and retained offline. |
| Research recorder | `ResearchRecorder` queues the completion event, persists the journal to `mmc.research.v1:<session_id>` after its 200 ms debounce, and calls `onSaved`. Application forwards that callback to `ResearchSync.saved()`. | Successful durable saves mark the session dirty for synchronization. |
| Construct result | `buildResearchBundle()` calculates the actual counters/accuracy/correct-count score from stored training/predictions and copies the stored completion time. A completed zero-prediction round is still a recorded result. | Missing/pending rounds are not fabricated as completed; zero is a valid observed result for a real completed timeout. |
| Durable synchronization | `ResearchSync` captures eligible saved sessions on its ten-second schedule, stores batches in the outbox, sends them with signed capabilities and verifies acknowledgments. | Authorization, ordered receipts, retry/backoff, replay boundaries and duplicate prevention remain in place. |
| Edge validation | Existing `mmc-research-ingest` validates the capability/session, schema and request budget, then normalizes the source bundle. | No anonymous write or privileged browser credential is introduced. |
| Database result | `normalizeResearch()` produces `session_results` rows. Existing `mmc_research_sync` inserts a new result or finalizes an incomplete one transactionally; completed result rows are immutable. | Actual result rows are written through the current RLS-scoped ingestion RPC. |
| Research view | `public.final_game_results` selects the stored result fields with security-invoker behavior. | A committed result is visible to authorized SQL inspection immediately; an open grid may need Refresh. |

A session can have a provisional `session_results` row once predictions exist, before completion; its `completed_at` remains NULL. Completion finalizes the same result ID. The view does not manufacture finality from an incomplete row. In the actual hosted session there are neither predictions nor provisional results.

The research score is the schema-v1 correct-count value, not the arcade leaderboard +100/−50 score. This task did not change either score or their presentation.

## Focused verification

Six existing research synchronization tests passed, including completed predictions/results, exact KNN/neighbor data, offline refresh, response-loss retry, duplicate receipts, replay, authorization and revocation. All HTTP/SQL test writes stayed in an isolated local server and disposable PostgreSQL.

Added one completion-specific test to `web3d/tests/research-sync.test.mjs`. It enrolls a synthetic local session before recording begins, uploads an incomplete checkpoint, performs the same stored timeout/completion operations used by `finishGame`, and lets the **real recorder debounce and real ten-second synchronization interval** execute. After completion there is deliberately no manual recorder flush, sync tick, online trigger or upload/export button. It verifies:

- One completed source result and a corresponding `public.final_game_results` row.
- Exact completion timestamp survives local storage, ingestion and SQL.
- A genuine simulated completed timeout with zero predictions still produces a zero-count result.
- Session status becomes completed, one completion event is stored, and the acknowledged outbox is empty.

The new focused test passed. No browser-generated production gameplay or synthetic hosted result was created. These tests validate the data path and SQL persistence; they do not substitute for the user's real completed production game.

## Changes and deployment

**No application, backend, KNN, view, schema, policy, authorization or leaderboard code changed.** Only test coverage and this investigation note were added. Pre-existing uncommitted database organization artifacts were preserved.

No technical defect requiring a runtime patch was confirmed. No game deployment or database migration was performed. Local backups, offline retries and current authorization protections remain unchanged.

## What remains for real production confirmation

A complete real authorized round is still needed. Use the normal game in your recognized browser, retain explicit own-test participation, complete Training Lab, and finish the actual round (timer expires or all challenge items finish). A pause, tutorial completion or merely opening MAIN_GAME is not a finished round. Stay on the results screen for the next scheduled synchronization; no extra save/upload button is required.

If offline, keep the local data and return online with valid authorization so queued records can retry. Closing/suspending the browser can delay delivery; the website cannot guarantee a background upload after it has stopped running. Never clear browser storage to troubleshoot pending data.

If a real results screen was already reached but the hosted row remains absent, inspect that same browser's completion timestamp, recorder journal, authorization expiry/revocation and `mmc.research.sync.v2:<session_id>` outbox/HTTP status next. Do not copy capability/Auth token values into messages or logs. Database evidence alone cannot establish that browser's pending state.

Authorized SQL Editor checks:

```sql
select session, session_status, current_stage, completed_at, saved_results, session_id
from public.student_sessions;

select session, result_number, total_predictions, correct_predictions,
       incorrect_predictions, accuracy_percent, research_score, completed_at, session_id
from public.final_game_results
where session_id = 'REPLACE_WITH_SESSION_ID';
```
