-- Presentation only. Source tables, policies, functions and data are unchanged.
-- security_invoker requires PostgreSQL 15+; verified hosted version: 17.11.
BEGIN;
CREATE VIEW public.student_sessions WITH (security_invoker=true, security_barrier=true) AS
SELECT 'Session ' || left(md5(s.id),10) AS session,
 s.id AS session_id, s.status AS session_status, s.checkpoint AS current_stage,
 s.started_at, s.completed_at, s.last_saved_at,
 s.active_ms / 1000.0 AS recorded_active_seconds,
 (SELECT count(*) FROM mmc_research.training_responses t WHERE t.session_id=s.id) AS training_responses,
 (SELECT count(*) FROM mmc_research.knn_models k WHERE k.session_id=s.id) AS saved_knn_models,
 (SELECT count(*) FROM mmc_research.encounters e WHERE e.session_id=s.id) AS encountered_items,
 (SELECT count(*) FROM mmc_research.prediction_explanations p WHERE p.session_id=s.id) AS predictions,
 (SELECT count(*) FROM mmc_research.activity_events a WHERE a.session_id=s.id) AS activity_events,
 (SELECT count(*) FROM mmc_research.feedback_records f WHERE f.session_id=s.id) AS feedback_records,
 (SELECT count(*) FROM mmc_research.retraining_events r WHERE r.session_id=s.id) AS retraining_events,
 (SELECT count(*) FROM mmc_research.session_results r WHERE r.session_id=s.id) AS saved_results
FROM mmc_research.research_sessions s;
COMMENT ON VIEW public.student_sessions IS 'Researcher-only: one row per source session; no names. Session is a short display label, not a unique identifier. Counts are actual saved records.';

CREATE VIEW public.training_lab_results WITH (security_invoker=true, security_barrier=true) AS
SELECT 'Session ' || left(md5(t.session_id),10) AS session, t.session_id,
 t.item_id AS training_item, t.presentation_order,
 CASE t.student_label WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' END AS student_selected_label,
 NULL::text AS correct_label, NULL::boolean AS answer_correct,
 t.response_seconds, t.response_time_basis AS timing_basis,
 t.features_displayed->>'smell' AS smell, t.features_displayed->>'texture' AS texture,
 t.features_displayed->>'softness' AS softness, t.features_displayed->>'color' AS color,
 t.features_displayed->>'shape' AS shape, t.presented_at, t.responded_at
FROM mmc_research.training_responses t;
COMMENT ON VIEW public.training_lab_results IS 'One row per recorded training response. Original zero-based order and timing precision preserved. Correct label/correctness are NULL: no answer key was collected at training time. Features are actual recorded clues, not current catalog lookups.';

CREATE VIEW public.knn_models_summary WITH (security_invoker=true, security_barrier=true) AS
SELECT 'Session ' || left(md5(k.session_id),10) AS session, k.session_id,
 row_number() OVER (PARTITION BY k.session_id ORDER BY k.id) AS model_number,
 k.k AS configured_k, k.feature_encoding_version AS encoding_version,
 jsonb_array_length(k.training_examples) AS training_examples,
 (SELECT count(*) FROM jsonb_array_elements(k.training_examples) e WHERE e->>'studentLabel'='food') AS food_examples,
 (SELECT count(*) FROM jsonb_array_elements(k.training_examples) e WHERE e->>'studentLabel'='non-food') AS not_food_examples,
 jsonb_array_length(k.training_vectors) AS training_vectors,
 CASE WHEN jsonb_array_length(k.training_vectors)>0 THEN jsonb_array_length(k.training_vectors->0) END AS vector_dimensions,
 (SELECT string_agg(key,', ' ORDER BY key) FROM jsonb_object_keys(k.encoder->'categories') key) AS categorical_features,
 (SELECT string_agg(key,', ' ORDER BY key) FROM jsonb_object_keys(k.encoder->'ranges') key) AS numeric_features,
 (SELECT string_agg((e->>'itemId') || ': ' || CASE e->>'studentLabel' WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' ELSE e->>'studentLabel' END,'; ' ORDER BY ord)
  FROM jsonb_array_elements(k.training_examples) WITH ORDINALITY AS examples(e,ord)) AS actual_training_labels
FROM mmc_research.knn_models k;
COMMENT ON VIEW public.knn_models_summary IS 'One row per actual saved KNN model. Summarizes original examples/vectors/encoder without copying data. Model number is presentation order, not training time or model version.';

CREATE VIEW public.gameplay_decisions WITH (security_invoker=true, security_barrier=true) AS
WITH decisions AS (
 SELECT e.session_id, e.id AS encounter_key, p.id AS prediction_key, e.item_id,
 e.encountered_at, p.recorded_at AS predicted_at, e.resolved_at,
 e.student_prediction, coalesce(p.predicted_label,e.munch_prediction) AS prediction,
 coalesce(p.ground_truth_label,e.ground_truth_label) AS ground_truth,
 coalesce(p.correct,e.correct) AS prediction_correct,
 e.monster_action, e.completion_status, p.k, p.effective_k, p.food_votes,p.non_food_votes,p.explanation
 FROM mmc_research.encounters e
 LEFT JOIN mmc_research.prediction_explanations p ON p.encounter_id=e.id AND p.session_id=e.session_id
 UNION ALL
 -- Keep real historical predictions without an explicit encounter association visible.
 SELECT p.session_id,NULL::text,p.id,p.item_id,NULL::timestamptz,p.recorded_at,NULL::timestamptz,
 NULL::text,p.predicted_label,p.ground_truth_label,p.correct,NULL::text,NULL::text,
 p.k,p.effective_k,p.food_votes,p.non_food_votes,p.explanation
 FROM mmc_research.prediction_explanations p WHERE p.encounter_id IS NULL
)
SELECT 'Session ' || left(md5(d.session_id),10) AS session, d.session_id,
 row_number() OVER (PARTITION BY d.session_id ORDER BY coalesce(d.encountered_at,d.predicted_at),d.encounter_key,d.prediction_key) AS decision_number,
 d.item_id AS item, d.encountered_at, d.predicted_at, d.resolved_at,
 CASE d.student_prediction WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' END AS student_prediction,
 CASE d.prediction WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' END AS knn_prediction,
 CASE d.ground_truth WHEN 'food' THEN 'Food' WHEN 'not_food' THEN 'Not Food' END AS correct_label,
 d.prediction_correct, d.monster_action, d.completion_status AS encounter_status,
 d.k AS configured_k,d.effective_k AS neighbors_used,d.food_votes,d.non_food_votes AS not_food_votes,
 (SELECT count(*) FROM mmc_research.prediction_neighbors n WHERE n.session_id=d.session_id AND n.explanation_id=d.prediction_key) AS saved_neighbors,
 (SELECT string_agg(n.training_item_id || ': ' || CASE n.student_label WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' END || ' (distance ' || n.distance::text || ')','; ' ORDER BY n.rank)
  FROM mmc_research.prediction_neighbors n WHERE n.session_id=d.session_id AND n.explanation_id=d.prediction_key) AS nearest_neighbors,
 d.explanation
FROM decisions d;
COMMENT ON VIEW public.gameplay_decisions IS 'Recorded encounters with explicitly associated predictions and ranked neighbor labels/distances; also includes unassociated historical predictions. No item/time guessing. Pending decisions keep NULL predictions. Multiple predictions for one encounter are distinct rows; decision number is display order only.';

CREATE VIEW public.final_game_results WITH (security_invoker=true, security_barrier=true) AS
SELECT 'Session ' || left(md5(r.session_id),10) AS session, r.session_id,
 row_number() OVER (PARTITION BY r.session_id ORDER BY r.completed_at,r.id) AS result_number,
 r.training_examples, r.items_encountered, r.total_predictions,
 r.correct AS correct_predictions, r.incorrect AS incorrect_predictions,
 r.accuracy AS accuracy_percent,r.score AS research_score,
 jsonb_array_length(r.confused_item_ids) AS confused_items,
 (SELECT string_agg(item,', ' ORDER BY ord) FROM jsonb_array_elements_text(r.confused_item_ids) WITH ORDINALITY AS items(item,ord)) AS confused_item_list,
 r.completed_at
FROM mmc_research.session_results r;
COMMENT ON VIEW public.final_game_results IS 'One row per source result, including replay results. research_score retains schema-v1 correct-count score, not arcade +100/-50 points. result_number is display order, not an inferred game round.';

-- public is chosen for Dashboard discoverability, NOT public data access.
-- Revoke default grants explicitly; only the existing restricted research reader gets SELECT.
REVOKE ALL ON public.student_sessions,public.training_lab_results,public.knn_models_summary,public.gameplay_decisions,public.final_game_results FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.student_sessions,public.training_lab_results,public.knn_models_summary,public.gameplay_decisions,public.final_game_results TO mmc_research_reader;
COMMIT;
