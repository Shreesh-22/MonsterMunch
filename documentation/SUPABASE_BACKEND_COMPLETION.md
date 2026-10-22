# Automatic collection — current workflow

**Enter name → Play → automatic save.** Fresh browsers require no login, email, collection period, activation, reference, access code, checkbox or upload button. Names use the existing private identity table; research views remain name-free. New adventures receive new UUIDs and invisible server-issued write authority. Existing RLS, validation, retries and idempotency remain. The research team handles participation in person. See [current implementation and verification guide](research/STUDENT_IDENTITY_AND_SESSION_TRACKING.md). All owner-sign-in and period workflows described below are historical and superseded.

# Owner browser recovery — October 21, 2026

Native browser upload delivery also now calls fetch without an invalid class receiver, fixing a browser-only pre-network failure confirmed by the full isolated round. The normal game now offers optional passwordless **Owner self-test access** when its saved owner identity is missing or unusable. A server-allowlist status check precedes explicit own-test participation; new adventures alone receive new capabilities. The eighteen historical local saves are not enrolled. See [exact recovery steps and verification limits](research/OWNER_AUTHORIZATION_RECOVERY.md). This supersedes earlier statements that only a remembered former login could enable normal-URL own-testing. Classroom collection remains disabled.

# Supabase backend completion — local preparation, 2026-10-17

## Normal-URL automatic own-test collection — 2026-10-19

This section supersedes the separate self-test launcher described below. Every game URL now loads normal gameplay, including outstanding invitation callbacks and former `research-test` URLs. The old sign-in/issue/renew dashboard client has been removed. No student account, special game URL, administrator event-by-event approval or capability-copy step is part of gameplay.

`NormalResearch` reuses the designated administrator's existing verified browser Auth session. A previous tab-scoped login is migrated on opening the normal game in that tab; subsequent visits in that browser can reuse the remembered identity. Auth credentials remain browser-managed user credentials, never service-role credentials. An unrecognized browser cannot securely be inferred to belong to the owner from its entered name: it remains local-only. A closed former tab's sessionStorage cannot be recovered by the website. This implementation does not silently authenticate new browsers or issue anonymous classroom grants.

The normal name-entry menu offers explicit own-test participation only after verifying the existing Auth session. The choice is remembered in this browser. Starting a new adventure automatically calls the existing authorized issuer, enrolls its new signed session ID before recording starts, and uses the existing local-first checkpoint/outbox pipeline. A five-minute renewal timer, page-load renewal and online renewal replace manual grant renewal. Expired user sessions refresh through Supabase Auth. Network/authorization failures preserve gameplay locally; they do not authorize retrospective upload of an unenrolled adventure. Browser concurrency and refresh-token lifetime can still require recovering the verified user session; no authentication bypass is added.

Declining participation stops locally enrolled sessions, clears pending enrollment, persists their stopped state and attempts server revocation of the current own-test grant. Other tabs observe the choice through storage events. Already transmitted requests cannot be recalled; existing hosted records require the separately approved withdrawal/deletion procedure. Offline revocation cannot be confirmed until the server is reachable; grants retain their short expiry. No source records or CSV exports are deleted.

Hosted architecture remains unchanged: existing project `rkuwptrqfxgatnhyrnih`, twelve forced-RLS research/identity tables, zero browser table grants, existing signed-capability validation, rate limits, receipts and duplicate prevention. Server enforcement remains administrator-self-test-only. Classroom collection is OFF until Professor Martin confirms the approved eligibility and consent/assent process and its trusted issuing mechanism. Entering a name and an anonymous checkbox alone confer no upload authority. Names are not in research uploads; leaderboard pseudonyms remain unchanged.

Verification: focused anonymous/participation/automatic-issuance/renewal/revocation checks plus existing synchronization, offline, acknowledgement and duplicate-prevention tests; TypeScript and production build. Earlier actual owner-test records prove partial production ingestion (session, training plan, 10 responses, KNN model, 4 encounters, 54 activity events). A complete new round from the normal URL still requires the user to play with their remembered identity and participation enabled. Predictions, neighbors and final results must not be claimed verified until observed in that actual round. No agent-generated production records were inserted.

---


## Simplified student experience — 2026-10-19 (America/Chicago)

Normal gameplay requires no researcher login or student account. Existing local-first recording, CSV export, durable retry queue, signed-capability ingestion, validation, rate limits and receipt-based duplicate prevention remain unchanged. No research upload is attempted without an eligible session capability. The approved classroom participation process is still missing: confirm the pre-game consent/assent content, eligibility evidence and trusted issuance mechanism with Professor Martin. A public checkbox alone must not mint authorization. Classroom collection remains blocked by the server's administrator-self-test-only enforcement. Names remain local, outside the identity-excluded research upload.

The separate researcher page is replaced with optional own-test access at `https://monster-munch-six.vercel.app/?research-test=1`. The normal `/` game renders unchanged. `/research-access.html` forwards outstanding invitations to the same game origin, preserving the Auth fragment only until consumption; the callback removes it immediately. Existing invitation and callback allowlists are preserved. Only the designated verified administrator must sign in for this temporary self-test route. Students are not sent there. No dashboard or new backend/table was added. Eligible gameplay uploads automatically after enrollment; there is no authorization per event.

Read-only hosted verification of the user's own authorized test found: 1 research session, 1 training plan, 10 training responses, 1 KNN model, 4 encounters and 54 activity events. The session reached MAIN_GAME with status incomplete; its eight committed synchronization receipts correspond to sync sequence 8. No predictions, neighbors, feedback, retraining or final results were present. This is partial live verification, not a completed-round claim. Its 14-minute capability is now expired; renew that test authorization to resume its queued records, or authorize a new test and start a new adventure. The agent did not generate production gameplay records.

All 12 research/identity tables retain forced RLS and zero direct anon/authenticated table grants. Public leaderboard read returned HTTP 200. Use `documentation/research/SUPABASE_RESEARCH_INSPECTION.sql` in the existing project's SQL Editor, scoped to your authorized session ID. No migration, identity upload, privileged browser credential, classroom activation or collection approval was introduced.

Focused checks: six synchronization/authorization tests; isolated callback browser test covering legacy redirect, same-origin test entry, fragment removal and explicit own-test consent; TypeScript; production build. Prediction/neighbor/result delivery still requires an actual completed authorized round. Optional feedback/retraining remain absent unless actually produced by supported gameplay; no measurements are fabricated.

---


## Administrator self-test access — 2026-10-18 (America/Chicago)

The user explicitly authorized inviting the email on their authenticated Supabase account as the sole research administrator, and authorized their own gameplay tests. Classroom participation is **not approved for activation**: the proposed after-game survey/consent workflow must first be confirmed with Professor Martin. No new institutional approval is claimed.

The existing issuer now supports enforced `MMC_RESEARCH_SELF_TEST_ONLY=true`. In that mode it accepts only a verified, server-allowlisted Supabase Auth identity and an explicit self-test attestation; signed grants bind the administrator ID and `administrator-self-test` purpose. Ingestion checks those signed fields as well as the registered capability, expiry, session, revocation and RLS. Anonymous visitors receive no grant, classroom issuance is denied, and direct browser research-table access stays blocked. No tables, database roles or RLS policies were added or relaxed. The approval identifier `administrator-self-test-v1` describes the user's written self-test authorization, not an institutional classroom approval.

`/research-access.html` is a separate sign-in callback and self-test launcher using the existing Auth and capability endpoints. It clears Auth fragments immediately, verifies the email/session server-side, keeps researcher tokens in tab-scoped sessionStorage, and never exposes a privileged key. An invited administrator can request a sign-in email, explicitly consent to their own test, issue/renew a 14-minute capability, launch the game in a new tab, and revoke their test authorization. Signing out ends researcher sign-in; use Revoke to end a live game's capability. The page is not a research-data dashboard or game settings panel. Public access to its HTML grants no permissions.

Only the invited account UUID is allowlisted; server authorization additionally requires `email_confirmed_at`. No browser user is granted service-role credentials, privileged SQL membership, or direct research reads. The existing Supabase project administrator can inspect research through SQL Editor with the existing read-only inspection script. Identity-excluded uploads and public leaderboard pseudonyms remain unchanged. No fixed deletion deadline is introduced; retention remains throughout the project/analysis subject to the approved withdrawal/deletion plan.

Before classroom activation, confirm the research team's responsibilities for eligibility, any required consent/assent, survey review, access and withdrawal/deletion. Proposed design: use a unique research session identifier and an approved opaque survey-linking token; maintain researcher-only participation states (pending, consented, declined, withdrawn); never treat a session ID or browser consent flag as authorization. Keep names in a separately restricted identity mapping, not gameplay or leaderboard records. The current game keeps names local and uploads no identity mapping. Declined/pending sessions receive no upload capability; withdrawal revokes capabilities and invokes the separately approved erasure procedure. Because current enrollment excludes historical local sessions, the proposed **survey after gameplay** workflow needs an approved deferred-enrollment/matching design before collecting those classroom sessions. No retrospective uploads or survey identity linkage are activated by this self-test setup.

Focused verification: six research/authorization tests, one isolated sign-in callback smoke test, TypeScript, production build and Deno checks. No real research record or fabricated production score was generated by the agent. Email verification and actual gameplay must be performed by the user; hosted receipt/table verification follows their play. Invitation status and production deployment outcome are reported in the task response.

---


## Automatic checkpoint integration — 2026-10-18 (America/Chicago)

This section supersedes the earlier disconnected/final-snapshot-only status. The deployed frontend constructs `ResearchSync`, enrolls a new session before its first recorder event, receives successful `ResearchRecorder.onSaved` callbacks, and schedules bounded checkpoint delivery every ten seconds and on connectivity restoration. `pagehide`/background saves remain local-first; refresh resumes only previously authorized sessions. No historical session is adopted. Browser network failures do not block gameplay.

The existing schema-v1 export model is preserved. Actual training labels/features/order/timestamps/foreground response times and `knn_models.training_examples/training_vectors` are copied unchanged. Activity, encounters, predictions, votes, neighbors/distances, optional feedback/retraining and results flow through the same snapshot normalizer. Unsupported ground-truth-at-training, game-version, label-revision, student-rating and detailed learning-stage measurements are not fabricated. The current UI has no independent student rating/correction controls; its visible feedback is game-generated correctness feedback. Optional `addFeedback`/`addRetraining` records are connected when an approved producer actually supplies them. Feedback's existing association is item/result, not a new encounter identifier.

Replay uses the existing session ID and archived rounds. Prediction/result IDs gain a round prefix only for replayed rounds; previous IDs and CSV column names remain stable. Archive checkpoints are queued before the new round snapshot. The database retains previous-round records rather than overwriting or deleting them. Source event/training/encounter IDs and timestamps are preserved. Schema-v1 research score semantics remain correct-count; actual arcade round duration/end reason already exist in the recorded `challenge_ended` activity metadata.

Two additive migrations, `202610180007_research_checkpoint_sync.sql` and `202610180008_research_event_order.sql`, were applied with the official Management API after a targeted hosted-column/history check and isolated PostgreSQL tests. Hosted versions: `20261019003059` and `20261019003404` (UTC-generated history version; local work date October 18). The fifteen-table architecture is unchanged. Three operational columns on research_sessions hold sequence, bounded receipt ledger and latest committed receipt time; five optional columns on the existing private capability-budget table register session/approval/consent-reference/issuance/revocation. A nullable activity `source_sequence` preserves actual recorder order, including equal timestamps, without backfilling historical order. Four new scoped UPDATE policies cover actual lifecycle tables. Existing 35 policies and browser restrictions remain. The new sync RPC is owned by the NOLOGIN/NOBYPASSRLS ingestion role; helper/management RPCs are not public. No original migration was replayed or renamed.

Checkpoint requests are at most 1 MiB, validated as identity-excluded schema-v1 bundles, with server-verified session capability and registry status. Stable keys and strict sequence ordering prevent stale updates and duplicated events; immutable training/model/prediction/feedback records reject conflicting changes. Database writes, receipt advancement and child associations are atomic. Revocation is rechecked under a database row lock in the persistence transaction. No read endpoint exposes research data.

The local queue coalesces only never-attempted snapshots within the same round. Attempted batches stay immutable through response loss, retries and refresh. It keeps at most eight pending snapshots and 4 MiB serialized text per session, up to 256 lifetime batches; journal/source files remain local when a limit/quota is hit. Complete matching receipts alone remove acknowledged queue copies; source journals and CSV exports remain. Retry delays increase from 15 seconds to 15 minutes. Invalid/conflicting/oversized batches block for review; expired/revoked grants hold pending records. Existing toast warnings flag failures without logging payloads. localStorage and capability storage are not an encrypted vault; use a controlled browser profile.

**Real collection and grant issuance remain disabled.** Production flags: `VITE_RESEARCH_SYNC=false`, `MMC_RESEARCH_COLLECTION_ENABLED=false`, `MMC_RESEARCH_ISSUANCE_ENABLED=false`. A server signing key is configured without exposing it. The approval ID and allowlisted staff identities remain unconfigured until the research team supplies the specific field/consent/US East hosting/access/retention/withdrawal plan. The existing approval checklist remains unresolved; instructor approval is not substituted for these decisions. No student or synthetic research rows were committed in production.

Technical capability-delivery workflow (implemented, not asserted approved): an explicitly allowlisted existing Supabase Auth researcher calls POST `/functions/v1/mmc-research-ingest/authorize` with their validated access token. `issue` requires an opaque consent-reference code and explicit attestation, and returns a new random session ID plus a 14-minute, approval-bound capability. Staff pass that grant using the game URL fragment `/#research=CAPABILITY`; the browser removes the fragment immediately and adopts it only for a new empty local adventure. Names stay local. `renew` requires the same consent reference and an existing nonrevoked registered session; a renewed fragment resumes that authorized session's queue. `revoke` invalidates that session's grants server-side. There is no student login, shared admin code, anonymous issuing endpoint or automatic consent assertion. A designated institutional staff identity, consent verification process, secure link handoff, renewal ownership and retention/deletion procedures still need approval/configuration before any flag is enabled. Do not include capabilities in query strings, public logs, screenshots or tickets.

Authorized SQL Editor inspection queries are in `documentation/research/SUPABASE_RESEARCH_INSPECTION.sql`. They match hosted columns, separate research results from arcade scores, avoid identity data, and distinguish browser-only pending batches from committed server receipts. Dashboard/project administration and MFA/role membership remain institutional responsibilities; no public dashboard or new researcher account was created.

Verification: one isolated HTTP end-to-end test exercises real recorder/item store/KNN -> authorization delivery -> durable queue -> actual Edge handler -> real migrated PGlite tables -> receipt/ack, including wrong student labels, exact vectors/distances, replay, optional feedback, offline refresh, lost response after commit and revocation. Focused tests also cover forged/expired tokens, unauthorized reads/writes, immutable conflicts, sequence replay, corrupt queues, quotas and CSV exports. All 51 focused tests, TypeScript/Vite build and Deno Edge checks passed. All 13 SQL inspection statements were validated against hosted columns with EXPLAIN only, without retrieving participant records. Hosted verification confirms 15 forced-RLS tables, 47 indexes, 39 research/identity policies (35 preserved plus four scoped updates), denied browser execution on all research RPCs, disabled ingestion/issuance HTTP 503 and working leaderboard RPC HTTP 200. Advisor findings remain the two intentional public-ranking warnings and one deny-all budget-table INFO. No full browser regression suite was run. Final production deployment results are reported in the task response. The global leaderboard and its configuration are preserved.

---


## Production integration — 2026-10-18

This section supersedes the earlier local-only deployment status below. Project identity was freshly verified as `rkuwptrqfxgatnhyrnih`, ACTIVE_HEALTHY, US East 1, PostgreSQL 17.11. MCP OAuth still fails; the authenticated CLI credential was used securely with the official Management API. MCP configuration remains read-only. No participant records were retrieved.

Hosted inventory: the original 11 `mmc_research` tables and `mmc_identity.session_identity` remain; 35 original research/identity policies are unchanged. Added `mmc_leaderboard.entries`, `mmc_leaderboard.rate_events`, and operational `mmc_ingestion.capability_budgets`. All 15 tables have enabled and forced RLS; browser roles have no direct table grants. The four RPCs are `mmc_leaderboard_top`, `mmc_leaderboard_submit`, `mmc_research_deliver`, and `mmc_research_budget`. Only the bounded ranking RPC is public. Delivery is owned by the restricted NOLOGIN/NOBYPASSRLS ingestion role, with session-scoped RLS and no identity access. The shared budget permits at most 12 attempts per short-lived capability. There are 45 indexes total.

Original research migrations were not replayed or renamed. Official migration application recorded these mappings:

| Local migration suffix | Hosted version |
|---|---|
| research_foundation (original) | 20261016025536 |
| research_access_design (original) | 20261016025537 |
| global_leaderboard | 20261018223103 |
| research_delivery_receipts | 20261018223104 |
| global_leaderboard_hardening | 20261018223106 |
| leaderboard_three_minute_rounds | 20261018223108 |
| research_ingestion_rpc | 20261018223156 |
| research_rpc_permissions | 20261018223806 |

Do not blindly run `supabase db push`: local historical filenames differ from hosted versions. The initial ingestion migration attempt rolled back on restricted-role ownership transfer. Its corrected transaction temporarily self-grants SET permission and removes that grant afterward; the original postgres membership remains ADMIN=true, INHERIT=false, SET=false. Hosted verification caught Supabase default function grants surviving ownership transfer; the follow-up permission migration revokes them while acting as the restricted owner. Fresh catalog and public HTTP checks confirm private delivery is denied.

Both `mmc-leaderboard-submit` and `mmc-research-ingest` were deployed. The research import map is supplied explicitly (`--import-map supabase/functions/deno.json`). JWT gateway verification is off because the research handler verifies its own HMAC-signed capability: audience, approval ID, session, scope, expiry (maximum 15 minutes), and explicit collection approval. Capability signing is server/research-authority-only; there is no public capability issuer. SQL RPCs are server-only. Secrets are never bundled in the browser.

The leaderboard client now generates random per-round pseudonyms independent of student names or research session IDs, including conversion of older pending named submissions before transmission. Actual 180-second durations are retained; both rule copies and the additive database constraint accept 1–180 seconds. Existing scores and local leaderboard behavior are preserved.

The existing Vercel project has production-only `VITE_GLOBAL_LEADERBOARD`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` configured for the verified project. Server-only origin/salt settings are configured in Supabase. No privileged credential was added to frontend variables.

**Research collection remains disabled by the user's explicit choice.** `MMC_RESEARCH_COLLECTION_ENABLED=false`; no approval ID or signing key has been provisioned, no gameplay upload hook is attached, and the default outbox transport remains disabled. A separately constructed authorized transport exists, rejects identity uploads, uses bounded requests, and relies on durable outbox receipt validation. The backend accepts only finalized schema-v1 identity-excluded bundles; local recorder/CSV/JSON behavior is preserved. No student data was uploaded and no synthetic production score was created.

Before any research activation: document the specific fields, consent/assent, US East hosting approval, access and retention/deletion plan; establish the trusted capability issuing/delivery workflow; account explicitly for replay/round snapshot boundaries before attaching any upload hook; then verify it in isolated staging. Anonymous play and existing local sessions require no accounts. Identity ingestion remains intentionally unsupported.

Hosted smoke checks: public ranking RPC HTTP 200 (empty board), private research RPC denied, research Edge handler HTTP 503 `collection_disabled`. Supabase security advisor reports two expected WARNs for public SECURITY DEFINER ranking reads and one INFO for the deny-all operational budget table. There are no other advisor findings at verification time. Public ranking exposes only rank/pseudonym/score/correct/items/is-you fields; table and research reads remain inaccessible.

Validation: TypeScript + Vite build; focused leaderboard/research/database/export/capability tests; Deno check of both Edge entrypoints; one isolated two-browser test covering an actual 180-second submission through the real handler/database, second-profile ranking read, duplicate prevention, pseudonyms, offline queue and local fallback. No unrelated browser suites were run. Production deployment outcome is recorded in the task's final report.

---


The backend is substantially implemented and locally tested. **Hosted deployment and research activation are not complete or authorized by this task.** Research ingestion remains hard-disabled, the game has no research upload hook, and no hosted database/Edge Function/resource was modified. No student records were read or uploaded.

See [audit](SUPABASE_BACKEND_AUDIT.md) and [deployment checklist](SUPABASE_DEPLOYMENT_CHECKLIST.md).

## Verification boundaries

| Evidence | Result |
| --- | --- |
| Existing MCP tools | Available, but all four initial inspection calls failed: `OAuth token refresh failed: Failed to parse server response` |
| MCP configuration | Existing project_ref=rkuwptrqfxgatnhyrnih and read_only=true verified without printing credentials; unchanged |
| CLI project metadata | Successful read-only projects list: intended project, ACTIVE_HEALTHY, us-east-1, PostgreSQL 17.11.0.003, matching database host |
| Hosted schemas/history/RLS/functions/advisor | Not freshly verified; OAuth blocks MCP inspection |
| Historical hosted evidence | Setup report records two private schemas, twelve research/identity tables, 37 indexes, 35 policies, three restricted roles and repaired versions 20261016025536/20261016025537 |
| Local database | Disposable PGlite, all five migrations applied in dependency order, including proposed receipt/hardening migrations |
| Hosted changes | None; no db push/reset/link/repair, migration application, function deployment, secret updates or production writes |

CLI metadata is not evidence that the new local code or migrations are hosted. The older verification and architecture files contain pre-repair statements; SUPABASE_SETUP_REPORT.md records the later successful historical repair. Restore OAuth before comparing today's live database to any local artifact.

## Existing features preserved

The canonical research schema v1, recorder, local storage, JSON and CSV ZIP exports, actual frontend KNN model/results, twelve-table database design and existing RLS/role definitions were reused. The global leaderboard already existed: a separate private schema, constrained score table, rate events, public limited read RPC, service-role-only submit RPC, Edge handler, queue/backoff and local fallback. None was recreated blindly.

No Phase 3 tutorial, keyboard, KNN animation, clue-review, Results, scoring, timer, audio or gameplay source was edited. Backend integration uses isolated modules; no new data-collection hooks were attached. Original migrations remain byte-identical.

## Research field audit against schema v1

This is a capability inventory, **not evidence of institutional approval**. The existing privacy checklist explicitly leaves collection approval unresolved.

| Candidate fields | Existing source and limitations |
| --- | --- |
| Session ID/start/completion | Stable per-adventure ID; observed timestamps/status/reasons, optional old start/completion values |
| Participant pseudonym | Session ID is available for correlation; no separately approved longitudinal participant identifier |
| Game version | Not collected as a dedicated field; KNN encoding version is present and is not a game version |
| Training object/label/order/time/features | Actual item ID, exact Food/Not Food label, sequence, displayed clues, foreground-active or legacy timing, model numeric/vector values |
| Expected category at training time | No independent truth label in the training-response record; do not manufacture one from the student's label |
| Encounters/prediction/K/neighbors | Source encounter IDs and timestamps, inspect/notice/action state, actual K/effective K, query and neighbor vectors/distances/student labels/votes, predicted label, evaluation truth/correctness |
| Student prediction/feedback/priorities | Optional schema support; current UI does not collect these. Missing values remain tagged/null and empty categories stay empty |
| Explanation LOOK/REMEMBER/COMPARE/VOTE/DECIDE, clue/replay/Continue views | Existing explanation snapshots and general UI activities are available; audio/animation hooks do not constitute approved stage-view telemetry. No new tracking added |
| Results | Existing v1 correct/incorrect/prediction totals, accuracy, completion and correct-count score |
| Total arcade points / gameplay-only elapsed time | Newer arcade scoring and challenge clock are not dedicated v1 research measurements. v1 results.score remains correct-count, not +100/−50 points; activeMs includes observed session phases |

A research-team decision and versioned schema review must precede any added game-version, participant-linking, arcade-point, detailed learning-view or new identity fields. Do not relabel old values or fabricate retrospective events.

## Prepared ingestion implementation

### Normalization and validation

`supabase/backend/research.ts` parses the existing strict schema, rejects unknown versions, malformed/cross-session IDs and inconsistent bidirectional explanation/encounter links, checks vector dimensions, and maps approved source values into the existing eleven research tables. The twelfth table is identity, which this pipeline deliberately cannot write.

- No backend KNN calculation: student labels, distance numbers, votes, query/training vectors and correctness are copied from actual source records.
- Existing `recorded`/`not_collected`/`not_applicable` status/reason provenance remains in field_status; absent values become NULL, not invented defaults.
- Training order, elapsed response seconds and feature snapshots retain their original precision.
- Referenced before/after result versions must actually be present; unsupported references are rejected rather than synthesized.
- Only completed/finalized snapshots are accepted. Incomplete exports remain valid locally, but are not uploadable by this first ingestion contract; child lifecycle UPDATE permissions are not broadened.
- Identity-bearing bundles are rejected, including first/last names. Exclude identity at export. There is no silent truncation into the nickname-only identity table.
- Envelope exportedAt participates in the immutable payload fingerprint; it is not added as a new research table column. The original bundle stays in the local outbox/export. The database mapping is not a verbatim JSON archive or a complete reverse-export implementation.

### Atomic storage and durable receipt

`supabase/backend/store.ts` accepts an injected transactional database adapter. A future restricted server login must be a member of the existing mmc_research_ingest NOLOGIN group and must not bypass RLS. No such login/credentials were created or requested.

Every delivery uses a real database transaction, `SET LOCAL ROLE mmc_research_ingest`, and a parameterized transaction-local session context taken from verified server authorization. All SQL identifiers come from the fixed normalizer; values use parameters.

The local receipt migration adds nullable technical `delivery_key_hash` and `payload_hash` columns, a paired-value CHECK and a partial unique delivery-key index to research_sessions. No new student measurements/tables or browser grants are introduced. SHA-256 hashes are operational idempotency metadata, not authentication.

The session INSERT establishes ownership of one finalized snapshot; FK-ordered child INSERTs and the receipt commit together. Identical content/key retries return the original received_at and accepted IDs. Changed content/key, reuse across sessions, existing incompatible session rows or conflicting child IDs fail without overwriting records. Any failed child write rolls back the session, receipt metadata and all prior children.

### Disabled Edge entrypoint and authorization contract

`mmc-research-ingest/handler.ts` implements bounded UTF-8/JSON intake (1 MiB), strict envelope/schema validation, exact allowed-origin checks, injected capability verification and approved-budget checks, session binding, safe errors and receipts after durable commit. Its public methods cannot retrieve research records.

Authorization must be institution-approved and issued/verified on a trusted server. It must bind session, expiry, research-write scope and collection approval. A guessed session ID, public project key, Origin or browser-supplied boolean cannot provide this authority. Tests inject synthetic capabilities only.

**The deployed entrypoint is intentionally inert:** enabled=false, no allowed origins, authorize=null, budget=false and no database connection. `config.toml` additionally retains verify_jwt=true. An environment variable cannot activate it. Production integration still requires the actual consent/capability issuer/verifier, shared abuse limiter, restricted PostgreSQL transaction-pool adapter and chosen gateway/auth model. Opaque capability designs must be reconciled with the JWT gateway rather than assuming they pass verify_jwt=true.

### Offline delivery preparation

`DeliveryOutbox.ts` is a separate, unconnected module; its default transport is DisabledResearchTransport. CENTRALIZED_COLLECTION_ENABLED is still false. No HTTP transport, interval, page-load flush or gameplay dependency was added.

Explicit enqueue durably stores an identity-excluded finalized bundle and stable retry key before sending. Conflicting or corrupt queued snapshots are preserved and rejected. A failed local write prevents transmission. Backoff uses capped exponential delay/jitter without a timer. A refresh preserves retries. Only a complete, matching session/key/record-ID receipt marks acknowledgement; partial receipts, network failure and response loss keep the original queued snapshot. Authorization/conflict/invalid-payload failures block retries for review. Neither acknowledgement nor failure deletes the journal or bundle.

The backend and client opaque receipt-ID mapping are checked for exact equality in tests. Only tests wire the pipeline together; no source session records are uploaded in the game.

## Leaderboard fixes

The original 202610180001 migration and its scoring/ranking/privacy boundaries remain unchanged. Proposed additive migration 202610180003:

- Serializes submit RPC validation/counting/insertion using one transaction advisory lock, closing concurrent rate-count races.
- Returns an existing row for an identical retry; rejects a reused key with different score/name/counts/duration as submission_conflict.
- Stops copying the HMAC client hash into permanent score rows (client_hash becomes nullable; new values are NULL). Temporary rate_events keep the hash for limits. Existing historical entry hashes are not erased by this migration; approve cleanup separately if any exist.
- Preserves SECURITY DEFINER, fixed search_path and existing EXECUTE ACLs. Public clients can read only the ranking RPC, not protected tables or submit RPC.

The Edge handler now reads bounded chunks before allocating JSON, safely handles hashing/dependency failures, maps conflicts to generic 409 responses and fails closed on missing server configuration. Logs remain codes only. CORS remains an exact allowlist, **not authentication**. Function configuration explicitly marks this public leaderboard endpoint verify_jwt=false, as required for its public/publishable-key calling model ([Supabase function configuration](https://supabase.com/docs/guides/functions/function-configuration)). This does not authorize research writes.

Client improvements stay in the backend client module: strict base-URL validation, safe ranking-row validation, persistent corrupt-queue preservation, no pruning of pending/rejected results, acknowledgement validation and terminal handling of conflicting keys. Up to 200 successful queue entries remain as before; reopening an ancient result after its successful marker is pruned is not a guaranteed dedupe scenario. Device storage clearing also removes retry keys. Local scores remain the fallback when storage/network/backend is unavailable.

Limitations: the browser can forge a plausible score/count tuple. Server validation enforces arithmetic, bounds, duration plausibility, dedupe and rate limiting; it cannot prove earned scores or independently validate learning. Public display format is first name plus one last initial, not anonymity. Free text can still be identifying; approve the name policy before enabling. Raw IPs are not stored by application SQL, but the HMAC input assumes a trusted gateway header. Verify header sanitization and shared-classroom NAT behavior; current limits are four new submissions/minute/client, twenty/hour/client and 300/minute globally. CORS cannot stop direct non-browser callers. Successful-submission cleanup of rate events is not a scheduled retention job; deployment needs an approved cleanup schedule. Provider infrastructure logs are outside the application's no-payload-log guarantee.

## Local migrations and history safety

| File | State |
| --- | --- |
| 202610150001_research_foundation.sql | Unchanged; historical hosted version 20261016025536 |
| 202610150002_research_access_design.sql | Unchanged; historical hosted version 20261016025537 |
| 202610180001_global_leaderboard.sql | Existing local Phase 2 migration unchanged; hosted application unverified |
| 202610180002_research_delivery_receipts.sql | New local proposal; adds two optional operational columns/index, no policies/grants |
| 202610180003_global_leaderboard_hardening.sql | New local proposal; replaces submit implementation and relaxes legacy client_hash nullability |

Do not run ordinary db push from this tree: original local research versions differ from hosted versions. Preserve the original files. A separately approved deployment worktree/baseline must map the verified existing versions and exact hashes before staging only genuinely pending files. No history repair, renaming or remote SQL was performed. [Supabase migration documentation](https://supabase.com/docs/guides/deployment/database-migrations) explains why local/history agreement matters.

## Security/privacy findings and approvals

Locally tested: all twelve research/identity tables retain forced RLS, browser access is denied, ingest context expires with its transaction, researchers/identity readers remain separated, and ingestion cannot write identity. The leaderboard is a separate schema and never reads research/identity. Server-only secrets/SQL are not imported into frontend source. No actual credentials were added or printed. Existing .env files were not read/changed; only the public example was inspected.

Research payload schema validation is not semantic proof that arbitrary metadata/free text lacks identifying content or that a browser measurement is authentic. Keep approved producer hooks and privacy review; do not add raw student text or trust session IDs as capability credentials. Local storage and exports remain unencrypted origin/profile storage, not a secured research vault. One active tab per session remains the recorder's supported timing model. The prepared outbox has an in-instance send guard; durable server idempotency handles concurrent/restarted senders, but localStorage is not a cross-process transactional database.

Before research activation: consent/assent, institutional/provider/region approval, identity policy, permitted fields, retention/erasure, researcher MFA/audit access, schema exposure and actual hosted Auth/API settings must be resolved. Identity ingestion and researcher dashboards remain out of scope/unimplemented. Real-row deletion currently needs a separately designed, authorized erasure procedure because FKs use RESTRICT and ingestion has no DELETE grant.

## Tests and implementation files

Results and logs: `documentation/backend-verification/`.

- **130/130** unit/database tests passed, including 16 new backend tests and existing research export integrity/security/game tests.
- **17/17** cross-device leaderboard browser checks passed against the local real-migration/handler stand-in: shared ranking, offline retry, duplicate prevention, rejected forged/impossible input, private-table/write denial and safe public fields.
- **35/35** existing gameplay browser checks passed; assertions unchanged and external requests blocked.
- TypeScript strict check and production build passed. Two existing third-party Zod PURE-comment warnings remain nonblocking.
- Both Edge entrypoints passed actual Deno 2.5.4 checks with the frozen dependency lock (not merely a Node mock).
- PGlite exercised all five migrations, catalog verification SQL, restricted-role inserts, forced RLS, receipt replay, conflicting keys, child rollback, exact KNN/label/vector round trips, optional missing provenance, feedback/retraining fixtures and response loss after durable commit.
- Prepared local research/identity inventory: still twelve tables and 35 policies; one receipt index raises private-schema indexes from 37 to 38. Hosted inventory is not claimed changed.
- Production bundle scan found no server-only secret-variable/SQL/ingestion-validator markers. No credential values were inspected or logged.
- The in-app browser connector failed with missing sandboxPolicy; existing standalone Playwright was used. Docker CLI exists but its daemon is unavailable, so real multi-connection PostgreSQL/Edge gateway staging checks remain outstanding. PGlite's successful advisory-lock invocation does not establish measured production contention/throughput.
- Full git diff --check still reports the pre-existing Application.ts trailing blank line, identical in the backup and preserved.

New files: supabase/backend/{research,store}.ts; functions/_shared/http.ts; mmc-research-ingest/{handler,index}.ts; functions/deno.json and deno.lock; supabase/config.toml; migrations 202610180002/202610180003; tests/backend_verification.sql; web3d/src/research/{DeliveryOutbox,deliveryIds}.ts; web3d/tests/backend.test.mjs; the three requested backend documents.

Changed files: supabase/tests/README.md (current verification instructions), leaderboard function handler/index, web3d/src/leaderboard/GlobalLeaderboard.ts, package.json (register backend tests only), tests/helpers/local-supabase.mjs (apply proposed migrations locally), tests/leaderboard-browser.mjs (stronger privacy assertion: permanent client_hash must be NULL). No old assertions were removed; privacy expectations were tightened for the retention improvement. Original foundation/leaderboard migrations, recorder/schema/exports and Phase 3 components are unchanged. Generated dist is only a local build.

No commit, push or deployment occurred. The next step is restore the existing MCP OAuth session, finish read-only hosted inventory/history/schema/security comparison, and obtain the specific staging/production approvals in the deployment checklist. No new remote write is needed to finish this local-preparation task.
