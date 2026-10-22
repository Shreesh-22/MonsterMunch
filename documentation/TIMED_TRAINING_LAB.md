# 20-second Training Lab (Oct 2026)

The Training Lab no longer stops after a fixed 10 items. Students now have **20 seconds** to teach Munch as many examples as they can.

## How it works

- **Timer**
  - **Start:** the countdown starts at **20 s** when the first item is on screen. It's shown at the top of the lab ("Time left 24s"), next to an **"Examples trained: N"** counter.
  - **Colour:** orange at **10 s**, red at **5 s**.
  - **One clock per session:** it never restarts per item and never goes below 0.
- **Answers**
  - **Flow:** one item at a time. Food / Not Food is saved immediately and the next item appears at once, with no 650 ms delay any more.
  - **Feedback:** a confirmation line plus a bump on the counter.
  - **Double clicks:** answers within 250 ms of a new item appearing are ignored, so a double click can't label the next item.
- **Which items:** new sessions use the 37-item training pool (pool-v3-timed), separate from the 37 gameplay items. Legacy plans retain their saved pool.
  - **Repeats:** after that the same saved training pool repeats, reshuffled per pass (deterministic per session) and never twice in a row.
  - **No new items:** gameplay-pool items are never used for new training plans.
  - **The plan:** the training plan (`order`) grows by one entry per item actually shown, so it always equals what the student saw.
- **Pause and hidden tabs:** the clock runs only while the Training Lab is the active screen and the tab is visible. The pause menu and hidden tabs stop it.
- **Refresh:** active time is saved about once a second (and when the page is hidden). It only ever goes up, capped at 20. A refresh resumes with the time left, never a fresh 20 s, and every answer is kept.
- **Time up:**
  - The buttons lock and no more answers are accepted.
  - The model is built and the existing completion and gameplay sequence follows.
- **No answers in 20 s:** no model is built. A clear message appears and a fresh 20 s attempt starts with the student's first answer. Nothing is discarded, because there was nothing to discard.
- **Older sessions:** saved limits remain authoritative, including existing 30-second labs. Old untimed plans remain untimed. Start a new adventure for the new 20-second default.

## KNN model (decision: latest answer per item)

- **Examples:** the model gets **one example per item answered**, carrying the student's **most recent** label for it. Labels are never corrected.
- **Unchanged:** K = 3, the feature encoding and the distances.
- **No repeats:** with ten or fewer answers, every answer is an example, exactly as before.
- **One or two answers:** the existing effective-K behaviour applies (2 neighbours with 2 examples, 1 with 1), and no examples are invented.
- **Why one per item:**
  - Unseen items in the saved training pool are presented before repeats.
  - A repeated item as separate examples would sit at the same distance twice and take two of the three neighbour slots.
  - The hosted research schema also requires distinct neighbour items (`UNIQUE (explanation_id, training_item_id)`).
  - This choice keeps the database unchanged.

## Research data

- **Every answer:**
  - It's in `training.responses`, one per presentation, with item, label, presentation order, response time and shown / answered timestamps.
  - It's synced as one `training_responses` row each. Rows are unique by `(session_id, presentation_order)`, so repeats are separate rows.
- **Repeats:** each response stores `attempt` (1, then 2+ for a repeat). The `training_label_submitted` event metadata carries `attempt` and `repeat`.
- **Training session:**
  - `training_started` records `timeLimitSeconds: 20` and `timed: true`.
  - `training_completed` records the answer count, distinct items, repeat answers, model examples, active seconds and the end reason (`time`).
  - The plan has the start and completion timestamps.
- **Model dataset:** the dataset actually used (one example per item) is the saved KNN snapshot, i.e. `knn_models.training_examples`.
- **Results:** `results.trainingExamples` is the number of answers.
- **No limits:** there's no 10-item limit anywhere in the recorder, schema, normalizer or database. The tables were already variable-length.
- **Prospective observations:** new responses separately record the actual training-time answer key, answer correctness, and attempt. Student labels remain unchanged. Migration `202610210001_training_observations_and_five_minute_rounds.sql` adds nullable columns; historical measurements remain NULL. RLS and authorization are unchanged.
- **Views:** checked in disposable PostgreSQL with all migrations, including the new simplified views:
  - `training_lab_results`: one row per answer, with repeats as separate rows.
  - `student_sessions.training_responses`: all answers.
  - `knn_models_summary.training_examples`: the model dataset.
  - `gameplay_decisions`: unaffected.
  - `final_game_results.training_examples`: all answers.

## Files

- **Changed source files:**
  - `src/items/TrainingController.ts`: clock, pause, persistence, repeats, expiry and the zero-answer retry.
  - `TrainingSelection.ts`: `timedTrainingItem`, `TRAINING_TIME_LIMIT_SECONDS`, `TIMED_SELECTION_STRATEGY`.
  - `ItemSessionStore.ts`:
    - new: `startTraining(…, timed)`, `appendTrainingItem`, `saveTrainingTime`, `restartEmptyTraining`
    - updated: `completeTraining(reason)`, `studentExamples` (latest per item), attempts and research metadata
  - `types.ts`: optional `timeLimitSeconds`, `activeSeconds`, `baseCount`, `endReason` and `attempt`.
  - The Training Lab screen: `TrainingLab.ts`, `components.css`, `ArcadeScreens.ts`, `Application.ts`, `contracts.ts`.
- **Tests:**
  - New: `tests/timed-training.test.mjs` (7 unit tests) and `tests/timed-training-browser.mjs` (24 checks).
  - Updated to the timed rules: the training helper `tests/helpers/real-training.mjs`, `challenge-browser.mjs` and `knn-browser.mjs`.
