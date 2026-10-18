# Research foundation implementation report

## 1–2. Supabase MCP status and project verification

Registered once and authenticated through official OAuth. Local Codex configuration verifies project scope
`rkuwptrqfxgatnhyrnih` and `read_only=true`. The running chat cannot hot-load the server (unknown MCP server).
A Codex restart followed by `/mcp` is required. **No successful project tool call or remote schema/security
inventory is claimed.** SQL design is provisional pending that inspection. See SUPABASE_ARCHITECTURE.md.

## 3. Existing inventory

The existing random-ID/nickname session setup, actual training responses, KNN encoder/training/query vectors,
neighbor explanations, encounter timestamps, actions and results were reused. Optional features were not
inferred from dormant telemetry/demo APIs. Full fifteen-question inventory is in RESEARCH_DATA_DICTIONARY.md.

## 4. Files created

- `web3d/src/research/schema.ts`, `ResearchRecorder.ts`, `export.ts`, `upload.ts`, `tool.ts`, `tool.css`.
- `web3d/research.html`, `web3d/.env.example` (placeholders only; existing env files untouched).
- `web3d/src/ui/local-fonts.css`, eight `web3d/public/fonts/*.woff2` files, two licenses and SOURCES.json.
- `web3d/tests/research.test.mjs`, `web3d/tests/research-browser.mjs`.
- Two versioned SQL files under `supabase/migrations/`, and `supabase/tests/README.md`.
- Documentation: RESEARCH_DATA_DICTIONARY.md, RESEARCH_SCHEMA.md, SUPABASE_ARCHITECTURE.md,
  DATA_EXPORT_GUIDE.md, PRIVACY_AND_APPROVAL_CHECKLIST.md, CLASSROOM_READINESS_AUDIT.md and this report,
  plus verification.log and screenshots/structured audit reports.

## 5. Files modified

`web3d/package.json`/lock; items `types.ts`, `ItemSessionStore.ts`, `ItemIntegration.ts`,
`TrainingController.ts`, `ItemEncounterSystem.ts`, `PredictionResults.ts`, `ItemPreview.ts`;
UI `Application.ts`, `SessionRepository.ts`, `templates.ts`, `mmc-ui.css`; and `tests/knn-browser.mjs`.
Build output under `web3d/dist/` is regenerated locally. Global Codex MCP configuration changed only to add
Supabase; no credentials are committed. Pre-existing unrelated local files were left alone.

## 6. Schema version

Canonical research schema and journals: **1**. Source save envelopes remain version 1. Runtime Zod validators,
explicit version rejection, stable IDs and a read-only legacy adapter preserve old saves. Missing values use
recorded/not_collected/not_applicable tags. No historical activities or labels are invented.

## 7. Activity events

18 runtime event types cover sessions, screens, meaningful UI actions, training, encounters, predictions,
completed monster actions, results and download requests. The recorder batches local writes, handles errors,
deduplicates semantic source events and preserves events across reload. Seven additional feedback/retraining
event kinds are prepared only. No per-frame, pointer-path or unrelated keystroke tracking was added.

## 8–10. Training, encounters and feedback

Training preserves session/response/item IDs, order, actual displayed features and labels, presentation/response
timestamps, active response seconds, legacy timing provenance and optional priorities. Encounters preserve
source IDs, actual timestamps, features, optional separate student prediction, Munch KNN label/action,
K/version/vectors, complete nearest examples/labels/distances/votes, truth, correctness, animation and completion.
Feedback/retraining APIs/types accept optional real ratings/corrections/changed examples/features and before/after
model/results IDs or snapshots. No new feedback/priorities/prediction/retraining UI or automatic retraining exists.

## 11–12. Exports

Validated complete JSON and a ZIP of twelve CSV tables plus manifest support incomplete/completed sessions.
Nested neighbors are separate rows; optional/flexible data retains JSON and explicit missing states. CSV escaping,
formula protection, numerical precision, stable names/IDs and associations are tested. Nicknames are excluded by
default; filenames never use them. Localhost-only development tool: `/research.html`, with explicit no-authentication
and origin limitations. No deployed researcher dashboard or production-origin export utility exists.

## 13–15. Database and RLS designs

Twelve tables: research_sessions, session_identity, activity_events, training_plans, training_responses,
knn_models, encounters, prediction_explanations, prediction_neighbors, feedback_records, retraining_events,
session_results. Local migration versions `202610150001` (private normalized schema) and `202610150002`
(server-only role/policy design). Both executed successfully only in isolated local PostgreSQL/PGlite tests.
All tables ENABLE/FORCE RLS; browser roles have no grants/policies; composite FKs prevent cross-session links;
identity reading is separately authorized; no anonymous browsing/updating/deleting or browser admin credentials.

## 16. Security boundaries

No real keys were added, no Supabase SDK/upload worker/endpoints were activated, no remote SQL/functions/branches
or auth settings were changed, and no student records were sent anywhere. Future server capability issuance,
validated session binding, rate/payload limits, immutable idempotent writes, offline outbox/acknowledgments,
researcher authentication and institutional approval are specified, not claimed as implemented. A session ID
is never ownership. The disabled transport rejects even if called. Local storage/downloads are not a secure vault.

## 17. Compatibility

Existing data is assembled/exported read-only; vectors/student labels and checkpoint behavior survive. Old
response times keep their recorded wall-clock numbers. Unknown/corrupt sources are preserved rather than
silently replaced. New adventures use separate IDs. Duplicate prevention, storage failures, refresh, ordinary
browser-process restart, anonymous-mode resume and 501-entry encounter history are tested. Forced crashes,
storage clearing/private mode and simultaneous multi-tab active-time accuracy remain browser limitations.

## 18–19. Audit and fixes

CLASSROOM_READINESS_AUDIT.md maps all 35 requested checks to evidence/limits. Fixed active-time measurement,
unsafe corrupt-source fallback, encounter-history truncation, existing Google Fonts external requests,
prompt-to-canvas focus restoration and misleading nickname/keyboard-preview wording. No city, collision,
movement-speed, KNN algorithm, map, original GLB or animation changes were made.

## 20–22. Verification results

- Automated logic/integration/security/PostgreSQL tests: **27/27 passed**.
- Full production-preview game + research hooks: **80/80 passed**.
- Local export/anonymous-mode/readiness browser checks: **22/22 passed**.
- TypeScript strict checks: passed.
- Production build: passed; two non-blocking Rollup warnings about third-party Zod PURE comments being removed.
- No application browser errors or unexpected off-origin requests in the final local audits.
- Headless Chrome desktop/emulated touch only; no physical-device performance or formal accessibility claims.

Commands and results are retained in verification.log. No tests were run against remote Supabase.

## 23. Research approval questions

The privacy checklist lists the eleven unresolved decisions: name policy; anonymity/coding; provider approval;
university infrastructure; identity access; consent/assent; retention; deletion; Qualtrics linkage;
central collection permission; and institutional security controls. No approval is presumed.

## 24. Remaining limitations

Remote Supabase inspection requires restarting Codex and remains unverified; schema adaptation may be needed.
No centralized ingestion/retries/outbox implementation or authenticated researcher dashboard is active.
Future feedback/retraining/priorities/student predictions have types/hooks only. The local export tool cannot
read production-origin saves. Exact concurrent-tab time accounting, forced-crash durability, screen-reader
accessibility and real classroom-device performance remain unverified/limited as documented.

## 25. Next steps and production safety

Restart Codex and complete read-only MCP inventory; resolve research/institutional decisions; review private
schema/policies against that inventory; authorize a development/staging security review before migrations;
then separately authorize server implementation/collection activation and any game deployment.

**No git push, Vercel deployment, remote migration or central activation occurred.** Production still returns
HTTP 200 with the pre-task JavaScript bundle `/assets/index-D1QiqqeP.js` and SHA-256
`b5c3f571a7fa78168ffc5b8bed53888cd9282eed2076e7197b94756a015e01c9`.
Vercel configuration is unchanged. Changes remain local for review.
