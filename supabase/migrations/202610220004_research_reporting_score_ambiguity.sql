-- Reporting-only precision guard: an exact timestamp is insufficient when multiple results share it.
-- Preserve source rows, columns, privileges, policies and both earlier reporting helpers.
BEGIN;
CREATE OR REPLACE VIEW mmc_identity.research_session_overview WITH(security_invoker=true,security_barrier=true) AS
SELECT i.first_name AS student_first_name,i.last_name AS student_last_name,
 CASE WHEN i.first_name IS NOT NULL AND i.last_name IS NOT NULL THEN i.first_name||' '||i.last_name END AS student_full_name,
 s.id AS session_id,(s.started_at AT TIME ZONE 'UTC')::date AS session_date_utc,
 s.started_at AS session_started_at,s.completed_at AS session_ended_at,
 CASE WHEN s.completed_at>=s.started_at THEN extract(epoch FROM s.completed_at-s.started_at) END AS session_wall_duration_seconds,
 s.active_ms/1000.0 AS recorded_active_duration_seconds,
 s.status AS completion_status,s.data_origin,
 t.total_training_attempts,t.unique_training_items,t.correct_training_answers,t.incorrect_training_answers,
 t.training_answers_with_correctness,
 100.0*t.correct_training_answers/nullif(t.training_answers_with_correctness,0) AS training_accuracy_pct,
 t.average_response_seconds,
 e.total_encounters,e.encounters_with_predictions,
 p.total_prediction_records,p.correct_predictions,p.incorrect_predictions,
 100.0*p.correct_predictions/nullif(p.total_prediction_records,0) AS knn_prediction_accuracy_pct,
 k.model_k,k.model_id,k.model_training_examples,k.saved_model_count,
 r.research_correct_prediction_count,r.game_points,r.completed_at AS final_completion_timestamp,
 r.result_id AS latest_result_id
FROM mmc_research.research_sessions s
LEFT JOIN mmc_identity.session_identity i ON i.session_id=s.id
CROSS JOIN LATERAL (
 SELECT count(*) AS total_training_attempts,count(DISTINCT item_id) AS unique_training_items,
 count(*) FILTER(WHERE answer_correct) AS correct_training_answers,
 count(*) FILTER(WHERE NOT answer_correct) AS incorrect_training_answers,
 count(answer_correct) AS training_answers_with_correctness,avg(response_seconds) AS average_response_seconds
 FROM mmc_research.training_responses WHERE session_id=s.id
) t
CROSS JOIN LATERAL (
 SELECT count(*) AS total_encounters,count(*) FILTER(WHERE munch_prediction IS NOT NULL OR EXISTS(
 SELECT 1 FROM mmc_research.prediction_explanations p WHERE p.session_id=e.session_id AND p.encounter_id=e.id)) AS encounters_with_predictions
 FROM mmc_research.encounters e WHERE e.session_id=s.id
) e
CROSS JOIN LATERAL (
 SELECT count(*) AS total_prediction_records,count(*) FILTER(WHERE correct) AS correct_predictions,
 count(*) FILTER(WHERE NOT correct) AS incorrect_predictions
 FROM mmc_research.prediction_explanations WHERE session_id=s.id
) p
CROSS JOIN LATERAL (
 SELECT count(*) AS saved_model_count,
 CASE WHEN count(DISTINCT k)=1 THEN min(k) END AS model_k,
 CASE WHEN count(*)=1 THEN min(id) END AS model_id,
 CASE WHEN count(*)=1 THEN min(jsonb_array_length(training_examples)) END AS model_training_examples
 FROM mmc_research.knn_models WHERE session_id=s.id
) k
LEFT JOIN LATERAL (
 SELECT r.id AS result_id,r.score AS research_correct_prediction_count,r.completed_at,
 CASE WHEN a.event_count=1 AND (SELECT count(*) FROM mmc_research.session_results same_time WHERE same_time.session_id=r.session_id AND same_time.completed_at=r.completed_at)=1 THEN a.game_points END AS game_points
 FROM mmc_research.session_results r
 CROSS JOIN LATERAL (
 SELECT count(*) AS event_count,max(CASE WHEN jsonb_typeof(metadata->'gameScore')='number' AND metadata->>'gameScore' ~ '^-?[0-9]{1,8}$' THEN (metadata->>'gameScore')::integer END) AS game_points
 FROM mmc_research.activity_events a WHERE a.session_id=r.session_id AND a.event_type='session_completed' AND a.occurred_at=r.completed_at
 ) a
 WHERE r.session_id=s.id ORDER BY r.completed_at DESC NULLS LAST,r.id DESC LIMIT 1
) r ON true;

CREATE OR REPLACE VIEW mmc_identity.research_session_details WITH(security_invoker=true,security_barrier=true) AS
SELECT o.student_first_name,o.student_last_name,o.student_full_name,o.session_id,
 to_jsonb(s) AS session_metadata,to_jsonb(i) AS identity_data,
 to_jsonb(o) AS session_summary,to_jsonb(tp) AS training_plan_data,
 t.training_lab_summary,t.training_lab_data,
 k.knn_model_summary,k.knn_model_data,
 g.gameplay_summary,g.gameplay_data,p.prediction_data,
 a.activity_history_data,r.final_results_data,f.feedback_data,rt.retraining_data
FROM mmc_identity.research_session_overview o
JOIN mmc_research.research_sessions s ON s.id=o.session_id
LEFT JOIN mmc_identity.session_identity i ON i.session_id=o.session_id
LEFT JOIN mmc_research.training_plans tp ON tp.session_id=o.session_id
CROSS JOIN LATERAL (
 SELECT string_agg(format('%s | %s
     Student: %s
     Correct: %s
     Result: %s
     Time: %ss',
 lpad(t.training_sequence::text,greatest(2,length(t.training_sequence::text)),'0'),t.item_name,
 coalesce(t.student_answer,'Not recorded'),coalesce(t.correct_answer,'Not recorded'),
 CASE t.training_answer_correct WHEN true THEN 'Correct' WHEN false THEN 'Incorrect' ELSE 'Not recorded' END,
 coalesce(round(t.response_seconds::numeric,2)::text,'Not recorded')),E'

' ORDER BY t.training_sequence,t.training_response_id) AS training_lab_summary,
 coalesce(jsonb_agg(jsonb_build_object('source',t.source_data,'item_name',t.item_name,'training_sequence',t.training_sequence,
 'student_answer',t.student_answer,'correct_answer',t.correct_answer) ORDER BY t.training_sequence,t.training_response_id),'[]'::jsonb) AS training_lab_data
 FROM mmc_identity.research_training_answers t WHERE t.session_id=o.session_id
) t
CROSS JOIN LATERAL (
 SELECT CASE WHEN count(*)>0 THEN format('K values: %s
Saved models: %s
Training examples per model: %s
Model creation timestamps/version chronology: Not recorded',
 string_agg(DISTINCT k.k::text,', ' ORDER BY k.k::text),count(*),
 string_agg(k.id||': '||jsonb_array_length(k.training_examples)::text,E'
' ORDER BY k.id)) END AS knn_model_summary,
 coalesce(jsonb_agg(jsonb_build_object('source',to_jsonb(k.*),'created_at',NULL,'version',NULL,
 'chronology_status','not_recorded_sorted_by_source_id',
 'training_example_names',coalesce((SELECT jsonb_agg(jsonb_build_object('example_index',ord-1,'item_name',mmc_identity.research_item_name(e->>'itemId')) ORDER BY ord)
 FROM jsonb_array_elements(k.training_examples) WITH ORDINALITY ex(e,ord)),'[]'::jsonb)) ORDER BY k.id),'[]'::jsonb) AS knn_model_data
 FROM mmc_research.knn_models k WHERE k.session_id=o.session_id
) k
CROSS JOIN LATERAL (
 SELECT string_agg(format('ENCOUNTER %s | %s
%s
Actual category: %s
Prediction result: %s',
 lpad(g.encounter_sequence::text,greatest(2,length(g.encounter_sequence::text)),'0'),g.item_name,
 CASE WHEN g.prediction_count=0 THEN 'Prediction: '||coalesce(g.recorded_monster_prediction,'Not recorded') ELSE (
 SELECT string_agg(format('Prediction %s | Monster prediction: %s | Result: %s | KNN votes: Food %s / Not Food %s',
 lpad(ord::text,greatest(2,length(ord::text)),'0'),
 CASE pp->'source'->>'predicted_label' WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' WHEN 'not_food' THEN 'Not Food' ELSE pp->'source'->>'predicted_label' END,
 CASE (pp->'source'->>'correct')::boolean WHEN true THEN 'Correct' WHEN false THEN 'Incorrect' ELSE 'Not recorded' END,
 pp->'source'->>'food_votes',pp->'source'->>'non_food_votes'),E'
' ORDER BY ord)
 FROM jsonb_array_elements(g.predictions_data) WITH ORDINALITY ps(pp,ord)) END,
 coalesce(g.recorded_actual_category,'Not recorded'),
 CASE g.recorded_prediction_correct WHEN true THEN 'Correct' WHEN false THEN 'Incorrect' ELSE 'Not recorded' END),E'

' ORDER BY g.encounter_sequence,g.encounter_id) AS gameplay_summary,
 coalesce(jsonb_agg(jsonb_build_object('source',g.source_data,'item_name',g.item_name,'encounter_sequence',g.encounter_sequence,
 'predictions',g.predictions_data,'explicit_student_actions',g.explicit_student_actions,
 'model_id',NULL,'model_reference_status','not_recorded') ORDER BY g.encounter_sequence,g.encounter_id),'[]'::jsonb) AS gameplay_data
 FROM mmc_identity.research_gameplay_encounters g WHERE g.session_id=o.session_id
) g
CROSS JOIN LATERAL (
 SELECT coalesce(jsonb_agg(mmc_identity.research_prediction_json(p) ORDER BY p.recorded_at,p.id),'[]'::jsonb) AS prediction_data
 FROM mmc_research.prediction_explanations p WHERE p.session_id=o.session_id
) p
CROSS JOIN LATERAL (
 SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.occurred_at,a.source_sequence NULLS LAST,a.id),'[]'::jsonb) AS activity_history_data
 FROM mmc_research.activity_events a WHERE a.session_id=o.session_id
) a
CROSS JOIN LATERAL (
 SELECT coalesce(jsonb_agg(jsonb_build_object('source',to_jsonb(r),
 'game_points',CASE WHEN a.event_count=1 AND (SELECT count(*) FROM mmc_research.session_results same_time WHERE same_time.session_id=r.session_id AND same_time.completed_at=r.completed_at)=1 THEN a.game_points END,
 'score_event_count',a.event_count,'score_event_ids',a.event_ids,
 'same_completion_time_result_count',(SELECT count(*) FROM mmc_research.session_results same_time WHERE same_time.session_id=r.session_id AND same_time.completed_at=r.completed_at)) ORDER BY r.completed_at NULLS LAST,r.id),'[]'::jsonb) AS final_results_data
 FROM mmc_research.session_results r
 CROSS JOIN LATERAL (
 SELECT count(*) AS event_count,max(CASE WHEN jsonb_typeof(metadata->'gameScore')='number' AND metadata->>'gameScore' ~ '^-?[0-9]{1,8}$' THEN (metadata->>'gameScore')::integer END) AS game_points,
 coalesce(jsonb_agg(a.id ORDER BY a.id),'[]'::jsonb) AS event_ids
 FROM mmc_research.activity_events a WHERE a.session_id=r.session_id AND a.event_type='session_completed' AND a.occurred_at=r.completed_at
 ) a WHERE r.session_id=o.session_id
) r
CROSS JOIN LATERAL (
 SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.occurred_at,f.id),'[]'::jsonb) AS feedback_data
 FROM mmc_research.feedback_records f WHERE f.session_id=o.session_id
) f
CROSS JOIN LATERAL (
 SELECT coalesce(jsonb_agg(to_jsonb(rt) ORDER BY rt.started_at,rt.id),'[]'::jsonb) AS retraining_data
 FROM mmc_research.retraining_events rt WHERE rt.session_id=o.session_id
) rt;

COMMIT;
