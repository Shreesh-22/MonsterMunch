# Reporting example — engineering data only

This is the previously documented engineering session `d93aef51-4f06-4c75-9ed4-228cfb94680f`, not a student observation. No new hosted test record was created.

```json
{
  "student_first_name": "Verification",
  "student_last_name": "Readiness One",
  "student_full_name": "Verification Readiness One",
  "session_id": "d93aef51-4f06-4c75-9ed4-228cfb94680f",
  "session_date_utc": "2026-10-22",
  "session_started_at": "2026-10-22 15:31:50.513+00",
  "session_ended_at": "2026-10-22 15:37:12.881+00",
  "session_wall_duration_seconds": "322.368000",
  "recorded_active_duration_seconds": 325.028399999976,
  "completion_status": "completed",
  "data_origin": "automated-verification",
  "total_training_attempts": 4,
  "unique_training_items": 4,
  "correct_training_answers": 0,
  "incorrect_training_answers": 4,
  "training_answers_with_correctness": 4,
  "training_accuracy_pct": "0.00000000000000000000",
  "average_response_seconds": 0.308424999982119,
  "total_encounters": 5,
  "encounters_with_predictions": 1,
  "total_prediction_records": 1,
  "correct_predictions": 1,
  "incorrect_predictions": 0,
  "knn_prediction_accuracy_pct": "100.0000000000000000",
  "model_k": 3,
  "model_id": "d93aef51-4f06-4c75-9ed4-228cfb94680f:model:initial",
  "model_training_examples": 4,
  "saved_model_count": 1,
  "research_correct_prediction_count": 1,
  "game_points": 100,
  "final_completion_timestamp": "2026-10-22 15:37:12.881+00",
  "latest_result_id": "d93aef51-4f06-4c75-9ed4-228cfb94680f:results:initial-model"
}
```

Training history (complete four-answer summary):

```text
01 | Wrench
     Student: Food
     Correct: Not Food
     Result: Incorrect
     Time: 0.31s

02 | Carrot
     Student: Not Food
     Correct: Food
     Result: Incorrect
     Time: 0.30s

03 | Alarm Clock
     Student: Food
     Correct: Not Food
     Result: Incorrect
     Time: 0.32s

04 | Strawberry
     Student: Not Food
     Correct: Food
     Result: Incorrect
     Time: 0.31s
```

Gameplay history (all five encounters):

```text
ENCOUNTER 01 | Egg
Prediction 01 | Monster prediction: Food | Result: Correct | KNN votes: Food 2 / Not Food 1
Actual category: Food
Prediction result: Correct

ENCOUNTER 02 | Plastic Apple
Prediction: Not recorded
Actual category: Not recorded
Prediction result: Not recorded

ENCOUNTER 03 | Potato
Prediction: Not recorded
Actual category: Not recorded
Prediction result: Not recorded

ENCOUNTER 04 | Magnet
Prediction: Not recorded
Actual category: Not recorded
Prediction result: Not recorded

ENCOUNTER 05 | Doughnut
Prediction: Not recorded
Actual category: Not recorded
Prediction result: Not recorded
```

KNN model summary:

```text
K values: 3
Saved models: 1
Training examples per model: d93aef51-4f06-4c75-9ed4-228cfb94680f:model:initial: 4
Model creation timestamps/version chronology: Not recorded
```

The complete vectors, encoder, neighbors, distances, raw timestamps, activity, results, and technical source fields are available in the live `mmc_identity.research_session_details` row. This example shows summary columns; the view itself does not truncate any JSON. Training accuracy 0% and KNN accuracy 100% describe different recorded observations (four engineering training labels versus one gameplay prediction); they are not contradictory and do not estimate classroom performance. The recorded active duration includes activity beyond the completion instant, so it is not the wall-clock session duration or five-minute game timer.
