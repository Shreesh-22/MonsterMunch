-- Authorized researchers: run in the Supabase SQL Editor for project rkuwptrqfxgatnhyrnih.
-- Private data: never publish results. Replace REPLACE_WITH_SESSION_ID with an authorized session ID.
-- This script is read-only. The final operational query requires a project administrator.
BEGIN READ ONLY;

-- 1. Session totals/status. Identifying information is deliberately excluded.
SELECT status, count(*) AS sessions FROM mmc_research.research_sessions GROUP BY status;

-- 2. Actual student labels, displayed features, original precision/order and response time.
SELECT session_id, count(*) AS training_examples FROM mmc_research.training_responses GROUP BY session_id;
SELECT id, item_id, presentation_order, student_label, features_displayed,
       presented_at, responded_at, response_seconds, response_time_basis
FROM mmc_research.training_responses WHERE session_id='REPLACE_WITH_SESSION_ID' ORDER BY presentation_order;

-- 3. Exact KNN input dataset/vectors, actual K and representation; not corrected ground truth.
SELECT id, k, feature_encoding_version, encoder, training_examples, training_vectors
FROM mmc_research.knn_models WHERE session_id='REPLACE_WITH_SESSION_ID';

-- 4. Gameplay/learning activity, in the exact recorder array order (legacy rows fall back to timestamp/ID).
SELECT event_type, count(*) AS events FROM mmc_research.activity_events
WHERE session_id='REPLACE_WITH_SESSION_ID' GROUP BY event_type ORDER BY event_type;
SELECT id, source_sequence, event_type, occurred_at, item_id, metadata FROM mmc_research.activity_events
WHERE session_id='REPLACE_WITH_SESSION_ID' ORDER BY source_sequence NULLS LAST,occurred_at,id;
-- Actual round duration/outcome already recorded by the challenge clock:
SELECT occurred_at, metadata->>'round' AS round, metadata->>'activeSeconds' AS active_seconds,
       metadata->>'limitSeconds' AS limit_seconds, metadata->>'reason' AS end_reason
FROM mmc_research.activity_events WHERE session_id='REPLACE_WITH_SESSION_ID'
AND event_type='ui_action' AND metadata->>'action'='challenge_ended' ORDER BY occurred_at,id;

-- 5. Predictions and the exact neighbors/labels/distances used, with explicit encounter association.
SELECT p.id,p.encounter_id,p.item_id,p.k,p.effective_k,p.predicted_label,p.ground_truth_label,
       p.correct,p.recorded_at,n.rank,n.training_item_id,n.student_label,n.distance,n.feature_vector
FROM mmc_research.prediction_explanations p
JOIN mmc_research.prediction_neighbors n ON n.explanation_id=p.id AND n.session_id=p.session_id
WHERE p.session_id='REPLACE_WITH_SESSION_ID' ORDER BY p.recorded_at,p.id,n.rank;

-- 6. Optional source feedback. Empty means no such responses were collected, not missing uploads.
-- The existing schema links feedback to item/result; it has no explicit encounter_id column.
SELECT id,occurred_at,item_id,feedback_kind,rating,corrected_label,results_before_id,results_after_id,field_status
FROM mmc_research.feedback_records WHERE session_id='REPLACE_WITH_SESSION_ID' ORDER BY occurred_at,id;

-- 7. Round results. Schema-v1 score is correct-count, NOT the arcade +100/-50 total.
SELECT id,training_examples,items_encountered,total_predictions,correct,incorrect,accuracy,score,completed_at
FROM mmc_research.session_results WHERE session_id='REPLACE_WITH_SESSION_ID' ORDER BY completed_at,id;

-- 8. Successful committed batch receipts (hashes only; no bearer capabilities).
SELECT id,sync_sequence,last_received_at,received_at,status,checkpoint
FROM mmc_research.research_sessions ORDER BY last_received_at DESC NULLS LAST LIMIT 50;
SELECT r.id AS session_id,(receipt.value->>'sequence')::integer AS sequence,
       receipt.value->>'received_at' AS received_at
FROM mmc_research.research_sessions r CROSS JOIN LATERAL jsonb_each(r.sync_receipts) receipt
WHERE r.id='REPLACE_WITH_SESSION_ID' ORDER BY sequence;

-- 9. Administrator only: authorization expiry/revocation and consumed attempts.
-- Pending/failed client batches exist only in that browser's mmc.research.sync.v2:<session> queue.
-- Failed SQL transactions create no research receipt; last_received_at is not a proof of client failure.
SELECT session_id,approval_id,issued_at,expires_at,revoked_at,attempts
FROM mmc_ingestion.capability_budgets WHERE session_id IS NOT NULL ORDER BY issued_at DESC LIMIT 50;
ROLLBACK;
