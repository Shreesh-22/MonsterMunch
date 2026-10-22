-- Presentation only. No source rows, policies, ingestion functions or existing views change.
-- Named reports belong to the EXISTING private identity schema and need BOTH reader roles.
BEGIN;
CREATE FUNCTION mmc_identity.research_item_name(p_item_id text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SECURITY INVOKER SET search_path='' AS $name$
 SELECT CASE p_item_id
 WHEN 'alarm_clock' THEN 'Alarm Clock'
 WHEN 'apple' THEN 'Apple'
 WHEN 'avocado' THEN 'Avocado (halved)'
 WHEN 'backpack' THEN 'Backpack'
 WHEN 'banana' THEN 'Banana'
 WHEN 'blue_cheese' THEN 'Blue Cheese Wedge'
 WHEN 'broccoli' THEN 'Broccoli'
 WHEN 'burrito' THEN 'Burrito'
 WHEN 'butter' THEN 'Butter Stick'
 WHEN 'butter_candle' THEN 'Butter Candle'
 WHEN 'candy_eraser' THEN 'Candy Eraser'
 WHEN 'carrot' THEN 'Carrot'
 WHEN 'cheeseburger' THEN 'Cheeseburger'
 WHEN 'cherries' THEN 'Cherries'
 WHEN 'chocolate_bar' THEN 'Chocolate Bar'
 WHEN 'chocolate_chip_cookie' THEN 'Chocolate Chip Cookie'
 WHEN 'chocolate_soap' THEN 'Chocolate Soap'
 WHEN 'coconut' THEN 'Coconut (opened)'
 WHEN 'cookies_cream_candle' THEN 'Cookies & Cream Candle'
 WHEN 'corn_cob' THEN 'Corn on the Cob'
 WHEN 'croissant' THEN 'Croissant'
 WHEN 'cupcake_bath_bomb' THEN 'Cupcake Bath Bomb'
 WHEN 'doughnut' THEN 'Doughnut'
 WHEN 'edible_mushroom' THEN 'Mushroom'
 WHEN 'egg' THEN 'Egg'
 WHEN 'fishing_hook' THEN 'Fishing Hook'
 WHEN 'flashlight' THEN 'Flashlight'
 WHEN 'french_fries' THEN 'French Fries'
 WHEN 'grapes' THEN 'Grapes'
 WHEN 'gray_rock' THEN 'Gray Rock'
 WHEN 'hairbrush' THEN 'Hairbrush'
 WHEN 'hammer' THEN 'Hammer'
 WHEN 'headphones' THEN 'Headphones'
 WHEN 'hot_dog' THEN 'Hot Dog'
 WHEN 'kitchen_sponge' THEN 'Kitchen Sponge'
 WHEN 'lemon' THEN 'Lemon'
 WHEN 'lemon_soap' THEN 'Lemon Soap'
 WHEN 'magnet' THEN 'Magnet'
 WHEN 'padlock' THEN 'Padlock'
 WHEN 'pancake_stack' THEN 'Pancake Stack'
 WHEN 'pear' THEN 'Pear'
 WHEN 'pencil' THEN 'Pencil'
 WHEN 'pepperoni_pizza' THEN 'Pepperoni Pizza Slice'
 WHEN 'pineapple' THEN 'Pineapple'
 WHEN 'plastic_apple' THEN 'Plastic Apple'
 WHEN 'popcorn_bucket' THEN 'Popcorn Bucket'
 WHEN 'potato' THEN 'Potato'
 WHEN 'pretzel' THEN 'Pretzel'
 WHEN 'rain_boot' THEN 'Rain Boot'
 WHEN 'rubber_duck' THEN 'Rubber Duck'
 WHEN 'scissors' THEN 'Scissors'
 WHEN 'smartphone' THEN 'Smartphone'
 WHEN 'sneaker' THEN 'Sneaker'
 WHEN 'soccer_ball' THEN 'Soccer Ball'
 WHEN 'strawberry' THEN 'Strawberry'
 WHEN 'strawberry_cupcake' THEN 'Strawberry Cupcake'
 WHEN 'strawberry_slime' THEN 'Strawberry Slime'
 WHEN 'sunglasses' THEN 'Sunglasses'
 WHEN 'sushi_roll' THEN 'Sushi Roll'
 WHEN 'taco' THEN 'Taco'
 WHEN 'teddy_bear' THEN 'Teddy Bear'
 WHEN 'tennis_ball' THEN 'Tennis Ball'
 WHEN 'toothbrush' THEN 'Toothbrush'
 WHEN 'toy_car' THEN 'Toy Car'
 WHEN 'toy_cheeseburger' THEN 'Toy Cheeseburger'
 WHEN 'toy_robot' THEN 'Toy Robot'
 WHEN 'umbrella' THEN 'Umbrella'
 WHEN 'vanilla_ice_cream' THEN 'Vanilla Ice Cream Cone'
 WHEN 'vanilla_ice_cream_candle' THEN 'Vanilla Ice Cream Candle'
 WHEN 'waffle' THEN 'Waffle'
 WHEN 'watermelon_slice' THEN 'Watermelon Slice'
 WHEN 'watermelon_sponge' THEN 'Watermelon Sponge'
 WHEN 'wrapped_candy' THEN 'Wrapped Candy'
 WHEN 'wrench' THEN 'Wrench'
 ELSE p_item_id END;
$name$;
COMMENT ON FUNCTION mmc_identity.research_item_name(text) IS 'Presentation-only catalog snapshot SHA256 e35eea2986a7e4e78571e15732884149c80736ff537edbdc5554fdad3522f676. Not a historical measurement or answer key; unknown IDs are displayed unchanged.';

-- One prediction and its explicitly FK-linked ranked neighbors. No model link exists in v1.
CREATE FUNCTION mmc_identity.research_prediction_json(p mmc_research.prediction_explanations)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $prediction$
 SELECT jsonb_build_object('source',to_jsonb(p),'item_name',mmc_identity.research_item_name(p.item_id),
 'model_id',NULL,'model_reference_status','not_recorded',
 'neighbors',coalesce((SELECT jsonb_agg(jsonb_build_object('source',to_jsonb(n),
 'item_name',mmc_identity.research_item_name(n.training_item_id)) ORDER BY n.rank,n.id)
 FROM mmc_research.prediction_neighbors n WHERE n.session_id=p.session_id AND n.explanation_id=p.id),'[]'::jsonb));
$prediction$;

CREATE VIEW mmc_identity.research_training_answers WITH(security_invoker=true,security_barrier=true) AS
SELECT i.first_name AS student_first_name,i.last_name AS student_last_name,
 CASE WHEN i.first_name IS NOT NULL AND i.last_name IS NOT NULL THEN i.first_name||' '||i.last_name END AS student_full_name,
 t.session_id,t.id AS training_response_id,
 row_number() OVER(PARTITION BY t.session_id ORDER BY t.presentation_order,t.presented_at,t.id) AS training_sequence,
 t.presentation_order, t.item_id,mmc_identity.research_item_name(t.item_id) AS item_name,
CASE t.student_label WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' WHEN 'not_food' THEN 'Not Food' ELSE t.student_label END AS student_answer,
 CASE t.ground_truth_label WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' WHEN 'not_food' THEN 'Not Food' ELSE t.ground_truth_label END AS correct_answer,
 t.answer_correct AS training_answer_correct,t.response_seconds,t.response_time_basis,
 t.attempt AS attempt_number,t.presented_at,t.responded_at,
 NULL::text AS model_id,'not_recorded'::text AS model_reference_status,
 t.features_displayed,to_jsonb(t) AS source_data
FROM mmc_research.training_responses t LEFT JOIN mmc_identity.session_identity i ON i.session_id=t.session_id;

CREATE VIEW mmc_identity.research_gameplay_encounters WITH(security_invoker=true,security_barrier=true) AS
SELECT i.first_name AS student_first_name,i.last_name AS student_last_name,
 CASE WHEN i.first_name IS NOT NULL AND i.last_name IS NOT NULL THEN i.first_name||' '||i.last_name END AS student_full_name,
 e.session_id,e.id AS encounter_id,
 row_number() OVER(PARTITION BY e.session_id ORDER BY e.encountered_at,e.id) AS encounter_sequence,
 e.item_id,mmc_identity.research_item_name(e.item_id) AS item_name,
CASE e.ground_truth_label WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' WHEN 'not_food' THEN 'Not Food' ELSE e.ground_truth_label END AS recorded_actual_category,
 CASE e.munch_prediction WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' WHEN 'not_food' THEN 'Not Food' ELSE e.munch_prediction END AS recorded_monster_prediction,
 e.correct AS recorded_prediction_correct,e.student_prediction_status,
CASE e.student_prediction WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' WHEN 'not_food' THEN 'Not Food' ELSE e.student_prediction END AS recorded_student_prediction,
 e.monster_action,e.completion_status,e.prediction_association,
 e.encountered_at,e.noticed_at,e.inspected_at,e.resolved_at,
 NULL::text AS model_id,'not_recorded'::text AS model_reference_status,
 e.item_features,p.prediction_count,p.predictions_data,
 CASE WHEN p.prediction_count=1 THEN (p.predictions_data->0->'source'->>'food_votes')::integer END AS food_votes,
 CASE WHEN p.prediction_count=1 THEN (p.predictions_data->0->'source'->>'non_food_votes')::integer END AS not_food_votes,
 a.explicit_student_actions,to_jsonb(e) AS source_data
FROM mmc_research.encounters e
LEFT JOIN mmc_identity.session_identity i ON i.session_id=e.session_id
CROSS JOIN LATERAL (
 SELECT count(*) AS prediction_count,
 coalesce(jsonb_agg(mmc_identity.research_prediction_json(p) ORDER BY p.recorded_at,p.id),'[]'::jsonb) AS predictions_data
 FROM mmc_research.prediction_explanations p WHERE p.session_id=e.session_id AND p.encounter_id=e.id
) p
CROSS JOIN LATERAL (
 SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.occurred_at,a.source_sequence NULLS LAST,a.id),'[]'::jsonb) AS explicit_student_actions
 FROM mmc_research.activity_events a WHERE a.session_id=e.session_id AND a.metadata->>'encounterId'=e.id AND a.event_type='ui_action'
) a;

CREATE VIEW mmc_identity.research_session_overview WITH(security_invoker=true,security_barrier=true) AS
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
 CASE WHEN a.event_count=1 THEN a.game_points END AS game_points
 FROM mmc_research.session_results r
 CROSS JOIN LATERAL (
 SELECT count(*) AS event_count,max(CASE WHEN jsonb_typeof(metadata->'gameScore')='number' AND metadata->>'gameScore' ~ '^-?[0-9]{1,8}$' THEN (metadata->>'gameScore')::integer END) AS game_points
 FROM mmc_research.activity_events a WHERE a.session_id=r.session_id AND a.event_type='session_completed' AND a.occurred_at=r.completed_at
 ) a
 WHERE r.session_id=s.id ORDER BY r.completed_at DESC NULLS LAST,r.id DESC LIMIT 1
) r ON true;

CREATE VIEW mmc_identity.research_session_details WITH(security_invoker=true,security_barrier=true) AS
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
 'game_points',CASE WHEN a.event_count=1 THEN a.game_points END,
 'score_event_count',a.event_count,'score_event_ids',a.event_ids) ORDER BY r.completed_at NULLS LAST,r.id),'[]'::jsonb) AS final_results_data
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

REVOKE ALL ON FUNCTION mmc_identity.research_item_name(text),mmc_identity.research_prediction_json(mmc_research.prediction_explanations) FROM PUBLIC,anon,authenticated,service_role,mmc_research_reader,mmc_research_ingest;
GRANT EXECUTE ON FUNCTION mmc_identity.research_item_name(text),mmc_identity.research_prediction_json(mmc_research.prediction_explanations) TO mmc_identity_reader;
REVOKE ALL ON mmc_identity.research_session_overview,mmc_identity.research_session_details,mmc_identity.research_training_answers,mmc_identity.research_gameplay_encounters FROM PUBLIC,anon,authenticated,service_role,mmc_research_reader,mmc_research_ingest;
GRANT SELECT ON mmc_identity.research_session_overview,mmc_identity.research_session_details,mmc_identity.research_training_answers,mmc_identity.research_gameplay_encounters TO mmc_identity_reader;
COMMENT ON VIEW mmc_identity.research_session_overview IS 'One row/session. Named private report; BOTH identity and research read privileges required. Percentages 0..100, known correctness only. Counts session-wide; scores latest recorded result, NULL if absent. UTC date; wall vs active durations separate. Unknown source stays NULL.';
COMMENT ON VIEW mmc_identity.research_session_details IS 'One row/session. Complete raw rows under source keys or raw arrays, including unassociated predictions, all models/results/feedback/retraining. [] means zero source rows, not proof of no behavior. Model chronology/references absent in v1 stay NULL. Names catalog-derived presentation only. JSON timestamps preserve database instants/precision; raw source numeric precision retained. Use SET TIME ZONE UTC for consistent serialization.';
COMMENT ON VIEW mmc_identity.research_training_answers IS 'One row/actual response, repeated attempts retained. Original zero-based order and source ID retained; training_sequence is 1-based display. No model association inferred. Full raw row in source_data.';
COMMENT ON VIEW mmc_identity.research_gameplay_encounters IS 'One row/encounter. All explicit predictions and FK-linked ranked neighbors nested. Scalar votes only with one prediction. Encounter fields never replaced by inferred predictions; consult predictions_data when multiple/missing. Actions linked only by same session and explicit metadata.encounterId, never item/time proximity. Full raw row retained.';
COMMIT;
