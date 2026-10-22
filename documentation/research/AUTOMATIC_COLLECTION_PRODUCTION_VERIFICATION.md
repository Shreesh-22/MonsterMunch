# Automatic collection: hosted production verification

Verified 22 October 2026 UTC (21 October, America/Chicago).

**Live:** https://monster-munch-six.vercel.app/

The deployed application supports **enter first/last name → Play → automatic private synchronization**, without student accounts, email, researcher sign-in, collection periods, participation controls or upload buttons. Participation/consent is handled in person by the research team, outside the game.

## Deployed implementation

- Application commit: `ffff6dd3edb7660745034740777a77d85d7928e8`.
- Vercel deployment: `dpl_CnzfVdw6q6jLryXF2QANoykTezmi`, READY, normal production alias.
- Existing Supabase project: `rkuwptrqfxgatnhyrnih`.
- Existing `mmc-research-ingest` Edge Function: version 11, ACTIVE.
- Hosted migrations: `20261022023253` (identity mapping/draft) followed by `20261022030801` (automatic enrollment, removes unused collection-period draft metadata). Original migration history is preserved. No research rows were deleted.
- Automatic collection flag is enabled. A technical server-only namespace scopes signed write capabilities; it is not an approval or consent reference.

## Real browser-to-hosted verification

A completely fresh Chrome context opened the normal URL. Two consecutive engineering players entered names, completed real Training Lab answers, created actual KNN models, interacted with an item and finished natural five-minute rounds on the same browser. Training used the actual 20-second clock. No browser Supabase Auth calls, prior setup, special URLs or time acceleration were used. A navigation shortcut positioned the engineering player near an item; actual KNN computation and gameplay recording ran normally.

The engineering names were `Verification Monday One` and `Verification Monday Two`. A nonsecret test header marked their data as `automated-verification`; it granted no additional permission. These are explicitly engineering records, not observations of students. Both remain stored for reproducibility and should be excluded from participant analysis.

| Session UUID | Training responses | Models | Encounters | Predictions / neighbors | Activity events | Final results | Game points |
|---|---:|---:|---:|---:|---:|---:|---:|
| `3f519371-c908-4d48-a806-dc5636d5f3ff` | 4 | 1 | 5 | 1 / 3 | 45 | 1 | 100 |
| `db8ee26f-0b8b-4355-b199-4cadc992b8c9` | 6 | 1 | 5 | 1 / 3 | 45 | 1 | -50 |

Each session also has one research session, one training plan and one private identity mapping. Exact first/last name strings match their respective UUID. All saved training item/order/labels/features/correctness/attempt/timing, model examples/vectors/K, encounters, prediction classes/vectors/votes, neighbor ranks/items/labels/distances/vectors, timestamps and final results were compared with their actual browser source. All matched. Both completed sessions acknowledged sequence 33, had empty pending queues and acknowledged identity uploads. No ingestion request was rejected.

All five existing views contain the expected records for each UUID: `student_sessions` (1), `training_lab_results` (4 or 6), `knn_models_summary` (1), `gameplay_decisions` (5), `final_game_results` (1). Research score remains correct-count semantics (1 / 0); game points are independently captured (100 / -50), not reconstructed or fabricated.

[Machine-readable hosted evidence](audit/AUTOMATIC_COLLECTION_PRODUCTION_VERIFICATION_20261022.json). [Fresh production menu](../screenshots/automatic-production/fresh-production-menu.png).

## Security and preservation

All 12 research/identity tables retain enabled and forced RLS. Anonymous/authenticated roles have no private table grants. Five public-schema research views remain restricted security-invoker views. Privileged enrollment/identity SQL functions are service-only. Names are separately transmitted through a write-only, session-scoped endpoint; no names appear in simplified views or public leaderboard. Browser code receives only scoped signed write capabilities, never service-role credentials.

Live anonymous reads of `student_sessions` and `final_game_results` returned 401; identity storage is not exposed through the default public API (404). Public pseudonym leaderboard reads returned 200. Engineering leaderboard submissions were intercepted in the browser harness to avoid polluting rankings; this verification does not claim a new production leaderboard write. Existing leaderboard code remains unchanged and its focused tests passed.

The public game deliberately permits fresh write-only session enrollment. It cannot distinguish supervised computers from arbitrary visitors or independently verify face-to-face consent or a real-world name. Origin validation, schema/size checks, network/session rate limits, signed capabilities and private RLS protect the database; they do not establish eligibility. The research team remains responsible for supervised use and the external participation process.

Existing historical journals are not automatically enrolled, and no historical browser sessions were uploaded by this change. Existing hosted rows were preserved. The unused period draft had no registrations or linked records before its replacement. No game mechanics, KNN algorithm, visuals or leaderboard behavior were changed.

## Focused local verification

- 72 focused test cases passed across enrollment, synchronization, research exports/schema, training/catalog, challenge and leaderboard checks. One stale test assertion was corrected to allow the existing dedicated network modules while continuing to prohibit privileged browser credentials and network calls in local recorder/export/schema modules.
- 19 isolated full-browser checks passed against migrated disposable PostgreSQL, including exact Unicode/whitespace names, distinct sessions for repeated/different names, selected-UUID resume, offline startup/retry, identity immutability/idempotency, complete data flows and historical exclusion.
- TypeScript, production build and Edge Function Deno checks passed.
- Two complete hosted production rounds passed as described above; no unrelated browser suite was run.

Security advisor retains existing findings: the private capability-budget table intentionally has no browser RLS policy; `mmc_leaderboard_top` intentionally allows public pseudonym-only SECURITY DEFINER reads; leaked-password protection remains disabled for the existing Auth configuration. The student workflow does not use Auth. No unrelated settings were changed.

## What is and is not collected

Actual Training Lab attempts (including repetitions when made), timing, labels/correctness, actual model examples/features, recorded encounters/predictions/neighbors/votes, activity/control attempts and completion/results synchronize automatically. Offline saves, retries, idempotent receipts and local exports are preserved. Feedback/retraining and optional independent student predictions are saved only when the game actually produces them; absent values are not invented. Names are deliberately absent from schema-v1 research bundles and saved through the separate private mapping instead.

Researchers should use the existing project's SQL Editor for the restricted identity lookup in `supabase/queries/research_identity_lookup.sql`, then filter any of the five views by the full UUID. Name lookup requires identity permissions; joined research lookup additionally requires research-reader permission. Participant-only analysis should select sessions with `data_origin='participant'`; historical NULL origin is not assumed participant data.

No software activation step is needed for the supervised student workflow. Open the normal URL, enter the student's names and click Play. Use Play for a new student/adventure; Continue explicitly resumes a selected prior UUID. Protect local browser profiles and exports, which can also contain names.
