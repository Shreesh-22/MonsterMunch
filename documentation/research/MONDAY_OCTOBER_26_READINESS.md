# Monday, October 26, 2026 — research preparation

## Training Lab changes

New adventures retain the existing 37 training / 37 unseen gameplay split within the unchanged 74-item catalog. The 37 eligible training IDs are shuffled once by session UUID, with no label-based alternation. The complete remaining sequence is persisted, while the research plan continues to contain only items actually presented. Every new item receives 15 foreground-active seconds. An answer resets that item countdown; pause, hidden tabs and interrupted-session recovery preserve remaining time. Original item presentation timestamps and active response duration survive recovery.

The first timeout ends training and builds K=3 from actual answers. An unanswered item receives no invented label. A zero-answer timeout ends the attempt without creating a model or permitting gameplay; the message directs the player to Escape → main menu → new adventure. Completing all 37 items ends cleanly without a 38th presentation. Historical saves keep their original timing/selection rules rather than rewriting prior training data.

No item classifications, KNN encoding/algorithm, scoring, five-minute game timer, identity collection, authorization, synchronization, CSV schema, leaderboard code or preparation keys were changed. Training timing scope is captured in existing research event metadata; schema-v1 exports and ingestion remain compatible.

## Hosted inventory and proposed cleanup — NOT executed

Snapshot: `2026-10-23T21:37:34.353981+00:00`. Existing project: `rkuwptrqfxgatnhyrnih`. **19 sessions, 16 leaderboard entries.**

**Propose only the 11 sessions below:** each has the explicit engineering marker and a matching controlled-run document/audit. Names, dates and scores alone are not classification evidence. All 11 have private identity mappings. Ten are completed; one is an interrupted engineering enrollment.

| Engineering session UUID | Research + identity rows | Linked score rows | Total to delete | Grants retained/revoked |
| --- | ---: | ---: | ---: | ---: |
| `1226e555-ff82-40a1-85e0-b440b1a9f590` | 6 | 0 | 6 | 1 |
| `1f3cecfd-32c9-45c0-8b4b-6105493a8733` | 63 | 1 | 64 | 1 |
| `3e7f7f04-5c6c-4563-a9e8-5c7159f95810` | 63 | 1 | 64 | 1 |
| `3f519371-c908-4d48-a806-dc5636d5f3ff` | 63 | 0 | 63 | 2 |
| `4c0c78fe-fdbc-4cf9-94b6-7e158c47fe60` | 63 | 0 | 63 | 2 |
| `7ba4f5c8-b799-42af-9c63-8fb4bd05d00e` | 63 | 1 | 64 | 1 |
| `a9451bd0-880d-4c20-a2f3-126e44ce0918` | 65 | 0 | 65 | 1 |
| `b62127bb-a9c9-4d6c-a88d-045e95421de3` | 66 | 1 | 67 | 1 |
| `d93aef51-4f06-4c75-9ed4-228cfb94680f` | 63 | 0 | 63 | 2 |
| `db8ee26f-0b8b-4355-b199-4cadc992b8c9` | 65 | 0 | 65 | 1 |
| `e8790b75-c5e1-40bb-a6c6-c2c11fdea8ba` | 65 | 0 | 65 | 1 |

**Total: 645 research/identity rows plus 4 leaderboard rows = 649 proposed deletions. Fourteen existing operational grant rows are retained, not deleted.**

| Table | Proposed rows |
| --- | ---: |
| `mmc_leaderboard.entries` | 4 |
| `mmc_research.encounters` | 50 |
| `mmc_research.knn_models` | 10 |
| `mmc_research.training_plans` | 10 |
| `mmc_research.activity_events` | 456 |
| `mmc_research.session_results` | 10 |
| `mmc_identity.session_identity` | 11 |
| `mmc_research.feedback_records` | 0 |
| `mmc_research.research_sessions` | 11 |
| `mmc_research.retraining_events` | 0 |
| `mmc_research.training_responses` | 47 |
| `mmc_research.prediction_neighbors` | 30 |
| `mmc_research.prediction_explanations` | 10 |

Exact linked leaderboard entries:

- `852735cc-e64c-4ea4-ada2-b2f2d32bdf53`
- `54779cf1-d497-42d5-84d8-51229428f4fb`
- `3e6323b7-4bd5-4884-bd84-201edd411238`
- `761d2572-a866-4d81-9793-c2a3c79b1100`

**Retain:** seven normal production-origin sessions (potential participant data), one historical/unclassified session, ten unlinked/unclassified leaderboard entries, and the two linked non-engineering scores. No consent or test status is inferred for these records. The private manifest includes their exact UUIDs/counts; they are omitted from Git to avoid publishing participant session metadata. This cleanup cannot honestly promise an empty leaderboard while ambiguous entries remain unapproved.

Public-safe engineering manifest: [MONDAY_CLEANUP_MANIFEST_20261023.json](audit/MONDAY_CLEANUP_MANIFEST_20261023.json).

## Verified backup

Protected directory: `/Users/shreesh22/Documents/Monster_Munch_City_Private_Backups/monday-cleanup-20261023T213733Z`.
Complete private inventory: `/Users/shreesh22/Documents/Monster_Munch_City_Private_Backups/monday-cleanup-20261023T213733Z/proposed-deletion-manifest.json`.

The backup includes all 15 application tables with every original column/JSON value, all 2,413 rows, the hosted migration history, schema catalog, restricted roles/memberships, RLS, indexes/constraints, views, table/schema/function permissions, and pinned copies of all 20 local SQL migrations. Identity records and operational hashes remain outside Git. Directory permissions are 700 and sensitive files 600; checksums were read back and verified. This is an application-data backup, not a backup of unrelated Supabase-managed Auth/storage resources or server secrets.

Restore was executed into disposable local PGlite PostgreSQL using the pinned migrations. All original row values matched in UTC; all 18 identity mappings matched. Schema comparison verified 285 columns, 146 PK/FK/check constraints (NOT NULL equivalence separately verified through column metadata across PostgreSQL versions), 48 indexes, 41 policies, 15 functions, nine views, three restricted roles/memberships, and table/schema/function permissions. Identity sequence was reseeded. No remote restore or mutation occurred.

To repeat the isolated restore (no hosted connection):

```sh
cd ~/Documents/Monster_Munch_City/web3d
MMC_BACKUP_DIR='/Users/shreesh22/Documents/Monster_Munch_City_Private_Backups/monday-cleanup-20261023T213733Z' node tests/restore-cleanup-backup.mjs
```

`SHA256SUMS.json` pins source data/catalog/migrations; `restore-verification.json` records successful restoration. `cleanup-simulation.json` records the optional local deletion/replay test. Do not bulk-restore this snapshot over production. A future approved rollback must restore only approved UUID rows, parent-first following `restore_order`, under a transaction with rechecked fingerprints and separately reviewed authorization state. Keep deny records unless reauthorization is explicitly approved.

## Preventing old outboxes from recreating deleted tests

Two independent retry channels exist:

1. Research: revoke only the 14 listed session grants. Keep them as permanent server deny records by setting `revoked_at` and `expires_at = infinity`; these are revoked tombstones, not long-lived usable capabilities. This avoids the legacy expiry-pruning function deleting the deny state. Existing grant validation rejects them, and enrollment rejects their UUIDs even after research parent rows are removed.
2. Leaderboard: public fallback deliberately accepts scores independently of research authorization. Deleting an entry alone forgets its idempotency key, so an old saved score can be recreated. This was reproduced in the disposable database. Session revocation alone is insufficient.

The proposed minimal additional protection is **four private submission-key tombstones** in the existing operational capability table plus a **new private BEFORE INSERT guard** on leaderboard storage. It rejects only replayed hashes of approved deleted entries, using existing terminal constraint-error handling. It does not change ranking, names, pagination, refresh, scoring, retries for other scores, public APIs, or the browser preparation key. No new table or public permission is needed.

Draft, deliberately outside automatic migrations: [proposed_test_score_replay_guard.sql](../../supabase/maintenance/proposed_test_score_replay_guard.sql). **It has NOT been applied. Because you asked to leave the leaderboard implementation unchanged, its installation requires your explicit approval as a narrow cleanup safeguard before any score deletion.**

The local simulation removed exactly 649 target rows, retained all unapproved rows byte-for-byte, revoked/retained the 14 grants, created four score tombstones, rejected old research capabilities and enrollment attempts, preserved tombstones through legacy expiry pruning, and rejected all four score replays. Its outer transaction was rolled back in the disposable database.

Before future execution: re-inventory inside one transaction; verify the exact approved UUIDs, original submission hashes, current row counts and FK graph. Stop on any mismatch, collision or unexpected dependency. Back up again if current state differs. Install the approved guard/deny state before deleting child-first. Preserve all existing schemas/functions/policies/grants/views. Verify remaining-source fingerprints, five reports, private identity restrictions, denied replays and fresh UUID enrollment. Never use a reset, disable RLS, clear browser storage or delete old backups.

## Approval requested

Approve exactly the 11 listed session UUIDs / 649 rows, the four listed leaderboard entry IDs, revocation and permanent retention of their 14 existing grants, four score-deny tombstones, and the narrowly scoped private insert guard. No ambiguous session or unlinked score is included. Until that approval is given, **production cleanup and revocation remain pending**.

## Verification and deployment

Training selection/persistence/KNN/export tests, browser checks and production build results are recorded in the accompanying readiness evidence. The backend test fixture was updated to include the already-existing training-observation migration; its missing `attempt` column caused five stale-fixture failures before that correction. No backend runtime code or hosted migration was changed.


**Pre-deployment verification:** 71 focused automated tests passed, TypeScript/production build passed, and real local browser checks passed for per-item reset, recovery, timeout, 37-item exhaustion and zero-answer handling. All hosted function writes were blocked/disabled during fixture browser testing; zero production verification records were created. Hosted read-only checks confirm 19 sessions and 16 scores remain present, all application-table RLS remains enabled, private identity schema access is denied to browser roles, and the proposed cleanup trigger is absent. Supabase advisor: zero errors, five existing warnings and one informational item, unchanged in category from the previous release. Existing zod annotation build warnings remain nonfatal.

Evidence: [MONDAY_READINESS_VERIFICATION_20261023.json](audit/MONDAY_READINESS_VERIFICATION_20261023.json). Deployment is performed independently of pending deletion approval.


**Production verified:** deployment `dpl_3TMbXkZDzCzEHb2coRaVjiS3yTJt`, code commit `f76806d`, reached READY at https://monster-munch-six.vercel.app/. A fresh production browser with hosted functions blocked verified 15-second per-item timers, resets, four unique presentations, three genuine UI answers, K=3 with three model examples, recorded response events, and timeout completion. Zero hosted records/scores were created. The public game remains fully connected in normal browsers; traffic blocking was confined to this isolated test context.

The old global leaderboard implementation and private preparation link remain unchanged. Operational rate-limit events and shared limiter buckets are not reliably session-associated and are retained; their normal expiry mechanisms remain intact. Production cleanup, capability revocation, the four score-deny tombstones and the proposed insert guard are still **not executed**.
