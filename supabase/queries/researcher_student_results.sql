-- READ ONLY, RESEARCHER ONLY. Save as a private query in Supabase SQL Editor.
-- Requires BOTH mmc_identity and research read privileges; ordinary API users cannot run it.
-- No view, function, grant, policy or data is created/changed by this SELECT.
-- Change filters below to filter one UUID or data origin. NULL includes all, including tests/unknowns.
WITH filters AS (
 SELECT NULL::text AS session_uuid, NULL::text AS data_origin
), results AS (
 SELECT i.first_name AS student_first_name, i.last_name AS student_last_name,
 s.id AS session_uuid, s.started_at AS session_started_at,
 s.status AS session_completion_status,
 t.answers AS training_questions_answered,
 t.answers_with_correctness AS training_answers_with_recorded_correctness,
 t.correct_answers AS correct_training_answers,
 round(100.0*t.correct_answers/nullif(t.answers_with_correctness,0),2) AS training_accuracy_percent,
 e.encounters AS gameplay_encounters,
 p.correct_predictions AS correct_gameplay_predictions,
 r.research_score, r.game_score AS game_points,
 r.completed_at AS final_completion_time,
 s.data_origin,
 r.result_number AS latest_result_number
 FROM mmc_research.research_sessions s
 LEFT JOIN mmc_identity.session_identity i ON i.session_id=s.id
 CROSS JOIN LATERAL (
  SELECT count(*) AS answers, count(answer_correct) AS answers_with_correctness,
   count(*) FILTER (WHERE answer_correct) AS correct_answers
  FROM mmc_research.training_responses WHERE session_id=s.id
 ) t
 CROSS JOIN LATERAL (
  SELECT count(*) AS encounters FROM mmc_research.encounters WHERE session_id=s.id
 ) e
 CROSS JOIN LATERAL (
  SELECT count(*) FILTER (WHERE correct) AS correct_predictions
  FROM mmc_research.prediction_explanations WHERE session_id=s.id
 ) p
 LEFT JOIN LATERAL (
  SELECT research_score,game_score,completed_at,result_number
  FROM public.final_game_results WHERE session_id=s.id
  ORDER BY completed_at DESC NULLS LAST,result_number DESC LIMIT 1
 ) r ON true
 CROSS JOIN filters f
 WHERE (f.session_uuid IS NULL OR s.id=f.session_uuid)
 AND (f.data_origin IS NULL OR s.data_origin=f.data_origin)
)
SELECT * FROM results ORDER BY session_started_at DESC NULLS LAST,session_uuid;
