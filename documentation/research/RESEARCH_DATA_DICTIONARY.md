# Research data dictionary — schema 1

This is a local foundation, not an approved collection protocol. No centralized collection is enabled.

## Inventory before this change

| Question | Actual implementation |
|---|---|
| Session identification | `crypto.randomUUID()`, independent of nickname |
| Name/nickname | Required nonempty nickname in the existing menu; stored in `mmc.sessions.v1` with checkpoint/progress |
| Labels | Actual Food / Not Food choices, order, five displayed clues, shown/answered times, response seconds, in `mmc.items.v1` |
| KNN | K=3, versioned encoder, vocab/ranges, student examples and vectors; no answer-key fitting |
| Predictions | Query ID/features/numeric dimensions/vector, three neighbors/labels/vectors/distances, votes, label, truth, correctness, reaction and completion |
| Encounters | Item, slot, spawn/notice/inspection/resolution timestamps, outcome |
| Results | Actual correct/incorrect counts and accuracy; completion timestamp |
| Priorities/student predictions/feedback | No player-facing implementation; fields were absent |
| Retraining | No implemented KNN retraining flow. The old `src/ml/TrainingSession.ts` demo and in-memory telemetry API are unused by the current item system |
| Persistence | localStorage survives refresh and ordinary browser restarts on the same origin/profile; not storage deletion/private mode or a new device |
| Exports/research retrieval | No existing supported JSON/CSV export or central researcher dashboard |
| Versions | Both existing storage envelopes use version 1; optional KNN encoding version is saved |
| Qualtrics | No active Qualtrics integration or game/survey association found in runtime source |

## Canonical entities

All exports have `schemaVersion: 1`, an ISO-8601 UTC `exportedAt`, and one session association. IDs are opaque
strings, allowing existing UUID sessions and old diagnostic/test IDs. New event IDs use 128 cryptographically
random bits. Existing source records acquire deterministic session-scoped IDs at export; source values are
not replaced or written back. IDs are not authorization credentials.

| Category / entity | Fields / meaning |
|---|---|
| A: session | ID, checkpoint, incomplete/completed status, observed start/completion/last-save times, first observation, prospective activity coverage, active milliseconds by screen |
| A: identity | Separate session-linked optional nickname; excluded from downloads unless explicitly selected. No email, IP, school, device fingerprint, age or additional identifier collected |
| B: activity | ID, session ID, typed event, ISO timestamp, screen, optional item, metadata and optional semantic dedupe key |
| C: training plan | Intended ten-item order, selection strategy, start/completion status and timestamps |
| C: training response | Stable response ID, session/item ID, order, exact displayed clues, actual student label, presented/responded timestamps, seconds, timing basis, optional feature priorities |
| C: model | K, feature encoding version, training IDs/student labels/features/dimensions/vectors, encoder categories/ranges |
| D: encounter | Stable encounter ID, slot/item, spawn timestamp (`encounteredAt`), notice/inspection/resolution times, feature snapshot if captured, separate student and Munch predictions, Eat/Leave, explanation link, truth/correctness, reaction/completion, association provenance |
| D: explanation | Query clues/dimensions/vector, predicted label, K/effective K/version, actual neighbor IDs/student labels/vectors/distances/order, votes/tie/explanation, evaluation/reaction and recorded time |
| E: feedback | Optional record ID/session/time/item, kind, thumbs rating, corrected label, changed examples/features, before/after results IDs |
| E: retraining | Optional ID/session, started/completed time, before/after result IDs and model snapshots; no automatic training or new UI |
| Results | Stable ID/session, actual training count, unique noticed/inspected items, prediction count, correct/incorrect, accuracy, score, confused IDs and completion time |

### Missing values

Every optional research measurement has an explicit tagged value:

- `{status:"recorded", value:...}`: actual observed/persisted source value.
- `{status:"not_collected", reason:...}`: the measurement was not captured (including legacy timing/activity).
- `{status:"not_applicable", reason:...}`: e.g. nickname collection explicitly disabled, or no item applies to a session event.

Empty feedback/retraining arrays mean no such records exist, not neutral feedback or a successful retraining.
The schema includes capability indicators documenting that those UIs are not implemented. Student prediction
is always separate from Munch's decision and is not inferred from an Eat/Leave action. Legacy feature
priorities are never inferred from the KNN encoder's weights.

### Provenance and time

Activity is prospective only. Legacy session start and active durations remain unknown. Old response times
are preserved as `legacy-wall`; new responses use `foreground-active` seconds, excluding pauses/background
time. ISO wall-clock times are preserved even if the device clock changes; durations use a monotonic clock.
`itemsEncountered` counts unique noticed/inspected items, not every offscreen spawned model. Actual prediction
counts remain a separate statistic. Legacy prediction/encounter association uses item/time matching and is
marked `legacy-item-time`; new records carry explicit encounter IDs.

### Activity types

Implemented runtime hooks: session_started, session_resumed, session_paused, session_completed,
screen_entered, screen_exited, ui_action, training_started, training_item_presented,
training_label_submitted, training_completed, gameplay_started, item_encountered, item_inspected,
prediction_generated, monster_action_completed, results_viewed and session_exported.

Prepared APIs only: feedback_submitted, label_corrected, training_example_added, training_example_removed,
feature_selection_changed, retraining_started and retraining_completed. No rows are invented for them.
`session_exported` means a download was requested; the browser cannot prove the file was retained on disk.
No raw pointer paths, animation-frame events or unrelated keystrokes are recorded.
