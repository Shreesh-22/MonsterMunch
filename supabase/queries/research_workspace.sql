-- READ ONLY. In Supabase SQL Editor, select and run ONE numbered query at a time.
-- Research-facing fields first; full session_id last for reliable joins/exports.
-- Optional filter for each query: WHERE session_id = 'REPLACE_WITH_SESSION_ID'
-- Results are private research data. Export only to approved researcher storage.

-- A1. Sessions
SELECT session, session_status, current_stage, recorded_active_seconds,
       training_responses, encountered_items, predictions, saved_results,
       started_at, completed_at, last_saved_at, session_id
FROM public.student_sessions
ORDER BY last_saved_at DESC, session_id;

-- A2. Training Lab. NULL correct_label/answer_correct means not collected, not incorrect.
SELECT session, training_item AS item, presentation_order, student_selected_label,
       response_seconds, timing_basis, smell, texture, softness, color, shape,
       correct_label, answer_correct, presented_at, responded_at, session_id
FROM public.training_lab_results
ORDER BY session_id, presentation_order;

-- A3. Actual saved models, not corrected training labels or regenerated vectors.
SELECT session, configured_k, training_examples, food_examples, not_food_examples,
       actual_training_labels, categorical_features, numeric_features,
       vector_dimensions, encoding_version, model_number, session_id
FROM public.knn_models_summary
ORDER BY session_id, model_number;

-- A4. Gameplay. Unresolved encounters show NULL prediction/outcome fields.
SELECT session, item, knn_prediction, correct_label, prediction_correct,
       monster_action, encounter_status, nearest_neighbors,
       food_votes, not_food_votes, neighbors_used, configured_k,
       encountered_at, predicted_at, resolved_at, explanation,
       decision_number, session_id
FROM public.gameplay_decisions
ORDER BY session_id, decision_number;

-- A5. Results. research_score is correct-count, NOT leaderboard arcade points.
SELECT session, total_predictions, correct_predictions, incorrect_predictions,
       accuracy_percent, research_score, training_examples, items_encountered,
       confused_item_list, completed_at, result_number, session_id
FROM public.final_game_results
ORDER BY completed_at DESC NULLS LAST, session_id, result_number;
