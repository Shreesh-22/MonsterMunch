# Local schema, recorder and compatibility

Implemented code lives in `web3d/src/research/`. `schema.ts` exports the Zod runtime validators and inferred
TypeScript types for schema version 1. It rejects unknown versions, invalid timestamps, duplicate IDs,
cross-session associations, missing explanation references and inconsistent neighbor-vote/result totals.
Validation failures never justify changing labels or reconstructing missing measurements.

`ResearchRecorder` is an event recorder, not a gameplay state manager. It subscribes to existing Application
transitions and receives source-event calls from the item store, training presentation and prediction flow.
No animation-loop instrumentation, automatic upload, Supabase client or transmission timer is introduced.
The source KNN algorithm is unchanged. Event IDs are stable after creation; semantic dedupe keys make source
responses/actions/completion idempotent. Legitimate visits/resumes remain repeatable events.

## Persistence

- Existing `mmc.sessions.v1` and `mmc.items.v1` envelopes remain version 1 and retain their old fields.
- Optional source fields add response ID/timing basis/priorities, encounter ID and prediction encounter link.
- Research journals are stored separately at `mmc.research.v1:<sessionId>` with explicit schema version.
- Writes batch after 200 ms, and flush on background/pagehide/export. Failed writes retain the in-memory
  journal and retry on a later event, export or explicit `flush()`. A single visible warning advises keeping
  the tab open. The game does not wait for research writes.
- Unreadable/unknown-version journals are not overwritten. Unreadable old item storage raises a recoverable
  error and preserves the original (including its existing unreadable-copy behavior). The previous 500-entry
  encounter pruning was removed; historical encounter rows are no longer silently truncated.
- Export assembles actual source snapshots read-only, assigns deterministic IDs for old records, and labels
  missing historical fields rather than manufacturing old events. Existing student labels/vectors remain intact.
- A new adventure has a new session ID and journal; previous sessions remain separate.
- Multiple-tab event merges preserve unique events/feedback. Concurrent active-time totals conservatively use
  maxima, not summed duplicate timers. Exact simultaneous multi-tab use of one session is unsupported: use one
  active game tab per student/session. localStorage is not transactional across processes.

## Timing

The recorder uses performance.now for active intervals and UTC ISO strings for event timestamps. Existing
StateManager overlays, visibility changes and pagehide delimit active visits. PAUSED, SETTINGS and MAP do not
count as active gameplay. Visible tutorial/training/completion/results reading does count as active session
engagement; per-screen totals separate those phases. New response time is the difference between active
TRAINING totals at presentation and submission. Events record both per-visit and screen-total active ms.
Background pages do not accrue time, and no elapsed background interval is added on browser restart.

A sudden process crash before a batch/pagehide flush can lose up to the pending batch; no browser-only design
can guarantee persistence after storage failure, disk loss or forced termination. Existing source gameplay
writes retain their current save semantics. Session data is unencrypted localStorage, not a secure research vault.

## Identification policy

`VITE_COLLECT_NICKNAMES=false` removes nickname entry and uses a generic display label plus stable random ID.
That generic label is not exported as a participant nickname (`not_applicable`). Existing saved names are not
deleted by changing this setting. Default configuration preserves the existing nickname workflow. This is a
build-time privacy choice, not a participant-consent determination or an authentication mechanism.

## Evolution

Unknown schema versions fail closed without rewriting stored data. Add future migration functions as explicit,
version-dispatched pure transformations with archived originals and fixtures. Schema 1's legacy adapter is
read-only. Do not reuse a response/event/model ID for a different measurement. Future retraining must store
new model/result records and link before/after snapshots, not replace the initial experiment history.
