-- READ ONLY: nonidentifying inventory. No names, raw JSON, token hashes or capability proofs.
-- Operational grant rows are NOT research data and must not be deleted blindly.
-- Compare with the approved exact UUID list before any future cleanup.
SELECT s.id AS session_uuid,
 s.data_origin,
 s.status,
 s.started_at,
 s.completed_at,
 1::bigint AS research_sessions,
 (SELECT count(*) FROM mmc_research.training_plans t WHERE t.session_id=s.id) AS training_plans,
 (SELECT count(*) FROM mmc_research.training_responses t WHERE t.session_id=s.id) AS training_responses,
 (SELECT count(*) FROM mmc_research.knn_models t WHERE t.session_id=s.id) AS knn_models,
 (SELECT count(*) FROM mmc_research.encounters t WHERE t.session_id=s.id) AS encounters,
 (SELECT count(*) FROM mmc_research.prediction_explanations t WHERE t.session_id=s.id) AS prediction_explanations,
 (SELECT count(*) FROM mmc_research.prediction_neighbors t WHERE t.session_id=s.id) AS prediction_neighbors,
 (SELECT count(*) FROM mmc_research.activity_events t WHERE t.session_id=s.id) AS activity_events,
 (SELECT count(*) FROM mmc_research.session_results t WHERE t.session_id=s.id) AS session_results,
 (SELECT count(*) FROM mmc_research.feedback_records t WHERE t.session_id=s.id) AS feedback_records,
 (SELECT count(*) FROM mmc_research.retraining_events t WHERE t.session_id=s.id) AS retraining_events,
 (SELECT count(*) FROM mmc_identity.session_identity i WHERE i.session_id=s.id) AS identity_rows,
 (SELECT count(*) FROM mmc_ingestion.capability_budgets b WHERE b.session_id=s.id) AS operational_grant_rows
FROM mmc_research.research_sessions s
ORDER BY s.started_at NULLS LAST,s.id;
