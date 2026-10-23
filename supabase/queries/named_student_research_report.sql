-- RESEARCHER ONLY: Supabase SQL Editor, existing postgres role or a role already
-- authorized for BOTH identity and research. Save this query privately.
-- One row per exact session UUID. Ordinary live views; no copies or backfills.
SELECT
 d.student_first_name AS "First Name",
 d.student_last_name AS "Last Name",
 d.student_full_name AS "Full Name",
 d.session_id AS "Session ID",
 o.session_started_at AS "Session Started (UTC)",
 o.completion_status AS "Completion Status",
 d.training_lab_summary AS "Training Lab Answers",
 o.total_training_attempts AS "Training Answers Submitted",
 o.training_accuracy_pct AS "Training Accuracy (%)",
 o.total_encounters AS "Gameplay Encounters",
 d.gameplay_summary AS "Gameplay Decisions and KNN Predictions",
 o.total_prediction_records AS "KNN Predictions",
 o.correct_predictions AS "Correct KNN Predictions",
 o.knn_prediction_accuracy_pct AS "KNN Accuracy (%)",
 o.research_correct_prediction_count AS "Research Score (Correct Predictions)",
 o.game_points AS "Game Points",
 o.final_completion_timestamp AS "Final Completion (UTC)",
 o.data_origin AS "Data Source"
FROM mmc_identity.research_session_details d
JOIN mmc_identity.research_session_overview o ON o.session_id=d.session_id
-- For one adventure, add: WHERE d.session_id='REPLACE_WITH_FULL_SESSION_UUID'
-- Name filters are convenient but do not uniquely identify a session.
ORDER BY o.session_started_at DESC NULLS LAST,d.session_id;
-- Timestamps display in the SQL session's timezone; choose UTC in SQL Editor.
-- Full precision/raw vectors/neighbors/all result versions remain in the details
-- view. Use research_reporting_workspace.sql for complete JSON/item-level exports.
-- NULL names mean no mapping was recorded; never infer them from other sessions.
