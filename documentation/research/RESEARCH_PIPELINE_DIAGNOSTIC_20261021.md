# Production research diagnostic — October 21, 2026

Project: `rkuwptrqfxgatnhyrnih`. Normal game: https://monster-munch-six.vercel.app/.

## Finding and limits of the evidence

At inspection, production was READY at Git commit `6311bc34e0059bf428c9bb7ce9f346158f6488ab`, including the expanded 74-item catalog. An outdated deployment does not explain the missing recent sessions.

The actual database contains one incomplete research session, ten training responses, one model, four spawned encounters, 54 activity events, zero predictions/neighbors, and zero final results. Its eight synchronization receipts prove **historical ingestion succeeded**, not that a recent completed round uploaded. The five presentation views show 1 / 10 / 1 / 4 / 0 rows, matching their source records. The old session ended at MAIN_GAME without a completion timestamp; tutorial skip and pause are among its latest events. The empty final-results view accurately reflects the empty results table.

There is only one registered capability: issued October 19 at 21:26:36 UTC, expired at 21:40:36 UTC, approved for administrator self-testing. There are zero live grants and no later issuance. Recent new adventures therefore have no hosted evidence of enrollment. Authorization/local-only operation is the leading explanation; the exact failure in the player's browser remains **unverified**. A prior grant is not reusable authorization for every new adventure.

The in-app browser connection failed before inspecting the existing tab: `codex/sandbox-state-meta: missing field sandboxPolicy`. No browser storage was cleared or inspected through an alternative profile. Consequently this report cannot assert the user's local journal/outbox counts, current participation, identity, renewals, or individual rejected-request statuses. Management API database inspection worked; the Supabase MCP OAuth transport did not. The existing MCP configuration remains read-only.

A read-only Edge logs query over the most recent 23 hours 50 minutes returned no matching ingestion requests. Log retention and request-attribute availability limit that result: it does not prove no attempts or no failures. No recent accepted upload is established by the database. Do not interpret local tests as production success.

## Pipeline and twenty diagnostic questions

1. Latest game deployed at diagnosis: yes, matching current main and expanded catalog.
2. Recorder: enabled in application and persists locally before synchronization.
3. New adventure: fresh UUID. Resume and Play Again retain the adventure ID; replay result/explanation IDs include the round identity. Separate rounds are not necessarily separate sessions.
4. Training: every accepted response persists locally, including repeated items and their presentation order.
5. Encounters: spawn/notice/inspect/resolve state recorded; new spawns now capture actual features even without a prediction.
6–7. Predictions and neighbors: generated from the actual KNN result, with explicit encounter association, rank, distance, votes, vector, and explanation. None exist in the hosted old session.
8. Results: recorded only on actual round completion; a spawned encounter or entering MAIN_GAME is insufficient.
9. Automatic synchronization: eligible sessions start automatically, tick every ten seconds, and now also request an immediate tick after completion has persisted.
10–11. Requests/responses: historical eight receipts demonstrate acceptance; recent actual browser requests are unverified. The new console diagnostic reports last authorization HTTP status and queued ingestion rejection reason without tokens.
12–13. Capabilities: signed and server-registered, scoped to a session, expiry enforced; only hosted grant is expired. Renewal failures previously had no specific diagnostic and are now surfaced while preserving local data.
14. Local-only classification: expected without verified owner browser identity and explicit own-test participation. It is now observable in diagnostics. A name is never consent.
15. Retry: durable outbox retains failed payloads, with retry/backoff and online wake-up; source records and CSV exports remain independent.
16. Acknowledgments: sequence/content checks precede acknowledging/removing queued payloads; replay is idempotent.
17. Discards: no intentional removal of failed source data. Capacity/storage/persistence failures remain diagnostic errors, not successful uploads. Existing local records are not silently adopted into newly approved sessions.
18. Views: ordinary live invoker views agree with source counts; no copied data.
19. Catalog: IDs are data, not a ten-item/33-item allowlist. Variable training counts and the 74-item catalog pass focused tests. Latest-per-item examples avoid duplicate KNN neighbors while retaining every response.
20. Old session: distinct queues and session capabilities isolate it from new sessions; an expired old capability does not enroll a new one. It is not evidence that the old record blocks new data.

## Research-field audit and alignment

“Supported” below means implemented producer → schema-v1 export → normalized server row → private storage, verified with focused local tests. It does **not** claim recent production observations exist.

| Group / fields | Status and source | Storage / presentation |
|---|---|---|
| Session ID, stage, start/completion, status, activity duration | Supported; prospective timestamps/activity only. Historical unavailable values remain NULL; duration is foreground recorded time, not fabricated total wall time. | `research_sessions`; `student_sessions` |
| Each item presented, presentation order, start/end plan | Supported in saved growing plan and activity; unanswered presentation can exist without a completed-response row. | `training_plans`, `activity_events` |
| Every student Food/Not Food answer, features, timing, order | Supported; exact student labels retained, foreground/legacy timing basis distinguished. | `training_responses`; `training_lab_results` |
| Training answer key, correctness, attempt | Previously missing from hosted rows. Now optional **prospective** observations captured separately at answer time; existing ten rows remain NULL. Repeated attempts preserve order and attempt count. | Three nullable response columns; readable view displays key/correctness and appended attempt |
| Total responses vs unique model examples | Both supported and deliberately different. Results count all responses; model uses latest student answer per distinct item. | Responses, `session_results`, `knn_models` |
| Actual KNN dataset, labels, unique examples, K/effective K, encoding, vectors | Supported from the actual model snapshot; ground truth never replaces a model label. | `knn_models`; `knn_models_summary`; explanations |
| Encounter IDs, items, features, timing, state | Supported; feature snapshot now captured at spawn, even for unclassified items. Historical absent features remain NULL. | `encounters`; `gameplay_decisions` |
| KNN class, ground truth, correctness, votes, neighbors, distances, rank, explanation | Supported from actual decision output, associated with encounter/round IDs; no predictions invented for unresolved encounters. | `prediction_explanations`, `prediction_neighbors`; readable decisions view (full details in sources) |
| Monster eat/leave, reaction/animation completion, encounter completion | Supported only when actually observed; unresolved fields remain NULL. | Encounter / explanation source records |
| Total/correct/incorrect predictions, accuracy, research score, confused items, completion | Supported only after a real round finishes; research score is distinct from arcade leaderboard scoring. Zero predictions after a completed round is a valid observed result. | `session_results`; `final_game_results` |
| Screen changes, training/gameplay start/end, pause/resume/results viewed | Supported prospective activity events; no reconstruction of pre-recorder history. | `activity_events`; session counts/duration |
| Independent student prediction, selected feature priorities, feedback ratings/corrections, retraining UI | Currently not collected / feature not implemented. Schema supports optional future feedback/retraining records; arrays stay empty and unavailable values remain NULL. This is not an ingestion defect. | Optional source fields; `feedback_records`, `retraining_events` |
| Names / identity | Excluded from automatic research payloads; identity permissions remain separate. | `mmc_identity` is separate and not joined into public views |

Stable session/item/encounter IDs and presentation order preserve joins. The same normalized immutable payload is replayed for retries. Historical payloads without new optional observations retain their original shape/field-status semantics. No old answer keys were backfilled from today's catalog.

## Changes and verification

- New Training Labs: **20 seconds**, unlimited accepted responses, unseen pool items before repeats, latest-per-item KNN examples. Saved older limits are retained.
- New gameplay rounds: **300 seconds (5:00)**. Timer continues during explanations/decisions. Existing in-progress decision expiry handling remains intact. Saved clock values remain authoritative.
- Leaderboard validators and hosted duration constraint now accept the same 300-second maximum; scores, rate limiting, pseudonyms and authorization were preserved.
- Completion immediately schedules the existing automatic sync after local persistence. Renewal diagnostics and `window.__mmcResearchDiagnostics()` expose local counts/status only, never names, labels, credentials or signed capabilities.
- Compatible migration `202610210001_training_observations_and_five_minute_rounds.sql` applied once as hosted version **20261022002627** before dependent deployments. It adds nullable observations, updates the existing training view, and widens the leaderboard duration constraint. Existing records' original-column fingerprints and all RLS policies match before/after; historical observations remain NULL.
- Existing Edge Functions `mmc-research-ingest` and `mmc-leaderboard-submit` deployed; no new backend or tables.
- **52 focused test cases passed** (51 in the combined run plus one added privacy-diagnostics case): timers, variable/repeated training, 74-item catalog, prospective truth, KNN snapshots, explanations/neighbors/results, sync, offline retry, authorization renewal, idempotency, views and leaderboard validation. TypeScript, Deno checks and production build passed. Build warnings: upstream Zod PURE-comment annotations removed by Rollup; no build failure.
- **24 isolated local-browser training checks passed** (20-second clock, multiple answers, refresh, pause/hidden, duplicate clicks, zero-answer retry, KNN and 5:00 game start). Outbound requests were blocked. These synthetic checks created no production research records.

- **36 isolated gameplay-browser checks passed**: timer continues through visualization/explanation, pause freezes it, reload restores it, expiry saves actual local results, replay does not duplicate predictions or score, and the next round receives 300 seconds. Both browser suites block outbound requests. Hosted anonymous/authenticated view reads were actually rejected; unauthenticated ingestion returned 401; the global leaderboard read returned 200. Twelve identity/research tables still have forced RLS, and browser roles have zero direct table grants. Hosted ingest is ACTIVE version 8; leaderboard submit is ACTIVE version 6.

## Old self-test cleanup — pending approval

Only one hosted research-session candidate exists: **`6ea5d949-665a-4afd-a0be-01cb1fbeb012`**, label **Session 2f2d4561e3**, started **October 19, 2026 21:26:48.899 UTC**, incomplete, MAIN_GAME. Its registered approval is administrator self-test; no identity rows or final results exist.

Exact associated research rows: 1 session, 1 training plan, 10 responses, 1 model, 4 encounters, 54 activity events = **71 rows**. Predictions, neighbors, feedback, retraining and results: zero. One capability-budget row must be retained as a **revoked tombstone**, not deleted, to reject stale uploads. Existing expiry alone is not a durable deletion safeguard if a grant can be renewed.

Verified backup: `~/Documents/Monster_Munch_City_Private_Backups/old-session-2f2d4561e3-20261022T003031Z/`. Exact PostgreSQL row JSON, hashes, inventory, restore SQL, and guarded pending deletion SQL are stored privately outside Git. Backup restoration was checked in disposable PGlite and reproduced all 71 rows and view counts 1/10/1/4/0. No production deletion or revocation has occurred.

After explicit approval only: lock and recheck fingerprints/counts, revoke this session's single capability registration (retain tombstone), delete just its 71 research rows in FK-safe order, commit atomically, then verify absence from all five views and unchanged unrelated/leaderboard rows/policies. On mismatch or failure roll back and stop. Local browser copies must be stopped/excluded from authorization; server revocation prevents stale queued payloads restoring deleted data. Restoration would require separate approval and must not un-revoke the tombstone.

## Production verification still needed

Open the existing normal game tab after deployment and run `window.__mmcResearchDiagnostics()` in DevTools Console. Share that output only; it omits tokens and names. Do not clear local storage. It reports current session ID, local response/model/encounter/prediction counts, completion, authorization/expiry, queue/acknowledgment state, and renewal status.

A real authorized new adventure must be played by its actual participant and completed, then acknowledged by ingestion. Compare its full ID and counts in the original tables and views. This is still required to verify a recent complete production round; no fake round was uploaded for this task. Classroom collection remains disabled pending approved participation/consent/assent workflow. Normal-URL enrollment still requires the existing verified owner's browser identity and explicit own-test participation; the diagnostics will identify when these are absent. No automatic public consent or capability issuance was added.

In Supabase SQL Editor (authorized researcher/dashboard access), use:

```sql
select * from public.student_sessions order by last_saved_at desc;
select * from public.training_lab_results where session_id = '<full-session-id>' order by presentation_order;
select * from public.knn_models_summary where session_id = '<full-session-id>';
select * from public.gameplay_decisions where session_id = '<full-session-id>';
select * from public.final_game_results where session_id = '<full-session-id>';
```

Views remain in public for Dashboard discovery, with security-invoker/barrier settings and anonymous/authenticated read privileges revoked. Public-schema location is not public access.
