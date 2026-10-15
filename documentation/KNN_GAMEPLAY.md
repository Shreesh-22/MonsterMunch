# Student-trained KNN gameplay

The existing 33-item catalog, 3D training viewer, ten-item balanced selection, encounter locations, city, maps,
Munch GLB and clips are preserved. `ItemIntegration` now connects those systems to real K-Nearest Neighbors.

## Algorithm and features

`src/items/KNN.ts` has no answer-key import. Its inputs are `ItemSessionStore.studentExamples()` plus each
training item's physical dimensions. Labels are the student's literal `food` / `non-food` choices, including
mistakes. The five categorical clue fields are smell, texture, softness, color and shape. Each is encoded
as a lowercased, sorted, multi-hot token block; token overlap represents shared descriptions, not an inferred
answer. Unknown tokens use one reserved component per field. Each block has L2 magnitude 1/sqrt(2), so its
maximum squared difference is one. Width, height and depth are min/max normalized using **training data only**,
clipped to [0,1], and weighted by 1/sqrt(3). Constant numeric features have zero contribution.

K defaults to three (or the number of examples if fewer). Euclidean distance orders neighbors, then training
order and stable ID break equal distances. Majority voting chooses the predicted label. A tied vote uses the
closest neighbor; equal distances again use training order and ID. Zero examples yield an actionable training
message, never invented labels. `ModelSnapshot` records K, encoding version, vocabularies, ranges, raw examples
and encoded vectors. Reload validates and restores the same model. Prediction outcomes never retrain it.

This is a small educational clue-based model, not semantic language understanding or a food-safety system.

## Flow

Training still displays ten real models, the existing five clue cards, and the same Food / Not Food buttons.
No correctness is revealed. After the final response, KNN fits on those responses, saves, and opens the existing
completion screen. Continue enters the city. Only items absent from the training set enter the test queue
(normally 23), at the same four validated locations and with the existing three-second refill delay.

Space/Inspect starts Thinking. After 1.4 seconds of active gameplay, the model predicts; only then does the
separate `GroundTruth` evaluator choose the reaction. No manual Feed/Leave choice exists. Movement is held
during the sequence and explanation, while pause, settings and maps remain available; original movement
speeds are unchanged. Pausing freezes the classifier timer and character animation. The explanation shows
the actual votes, neighboring examples, student labels, distances and expandable clues/normalized-size
explanation. Correctness is revealed after the reaction. Next encounter (button or Space) clears the item and
releases movement. Completion follows exhaustion of the unseen queue and the existing refill timing.

| Prediction / evaluation | Existing sequence |
|---|---|
| Food, correct | Thinking → Eating → Happy → Idle |
| Food, incorrect | Thinking → Eating → CoughPuke → Idle |
| Not Food, correct | Thinking → Happy → Idle |
| Not Food, incorrect | Thinking → Confused → Idle |

The existing `playOutcome` API and grip data use the same robotic hand and Eating markers (grab at 0.33 s,
consume at 1.20 s). No GLB, clip, Blender file, map or speed has been modified. Missing-character fallback still
records the decision, explicitly recording that its animation did not complete. Disposing during a sequence
cancels callbacks and releases the hand; a reload can retry an unfinished encounter.

## Persistence and results

Existing `mmc.sessions.v1` records are unchanged; `mmc.items.v1` adds optional fields, so old item records load:

- `knn`: K, feature-encoding version, encoder vocabulary/ranges, training IDs, student labels, raw features,
  numeric dimensions and encoded vectors.
- `predictions`: item ID, query features and vector, effective K, nearest training IDs/labels/vectors/distances,
  votes, tie explanation, predicted label, evaluation-only truth, correctness, animation outcome/completion,
  previously-trained flag and timestamp.
- `finalAccuracy`, `gameplayCompletedAt`.

Predictions are saved idempotently by item ID. Resume excludes recorded decisions even if the browser closed
before Next encounter. Interrupted unfinished decisions do not fabricate results. Storage failures preserve
the current explanation and Next retries the save. Old sessions without examples can return to training.
All data remains in this browser; no Qualtrics or other transmission was added.

Results display actual training count, encounters/predictions, correct and incorrect counts, accuracy, confused
items and a KNN explanation. Zero predictions gives 0%, with explicit text that no predictions exist. The results
checkpoint resumes with its original data. Stars are based on actual accuracy (90%: three; 65%: two; otherwise
one for a nonempty round), and score is the actual number of correct predictions.

## Validation

- `npm test`: 14 logic/integration tests (distance, normalization, categoricals, voting, ties, incorrect labels,
  truth isolation, ten-response training/model persistence, unseen items, all four reactions, results, legacy
  saves, 33 GLBs, automatic encounters, pause/resume, no silent retraining).
- `npm run build`: TypeScript strict checks followed by Vite production build.
- `npm run preview -- --host 127.0.0.1` then `npm run test:knn-browser`: Chrome browser suite, including all
  33 asset loads, training/answer hiding, mixed student labels, reload mid-training, double clicks, 23 unseen
  encounters, actual animations/hand attachment, all four outcomes, mobile layout, pause/map/minimap, final
  statistics and results resume. Only travel and game time are accelerated through existing diagnostic APIs.
- `tests/item-integration.mjs` runs this updated suite; the old manual Feed/Leave checks have been replaced.
- Browser launch uses the locally installed Google Chrome (`channel: 'chrome'`).

Screenshots and browser report are in `documentation/screenshots/knn/`.
