-- READ ONLY. All checks must return passed=true. One statement uses a consistent MVCC snapshot.
WITH d AS MATERIALIZED(SELECT * FROM mmc_identity.research_session_details)
SELECT 'one_overview_row_per_session' AS check_name,(SELECT count(*) FROM mmc_identity.research_session_overview)=(SELECT count(*) FROM mmc_research.research_sessions) AND NOT EXISTS(SELECT session_id FROM mmc_identity.research_session_overview GROUP BY session_id HAVING count(*)<>1) AS passed
UNION ALL
SELECT 'one_details_row_per_session',(SELECT count(*) FROM mmc_identity.research_session_details)=(SELECT count(*) FROM mmc_research.research_sessions) AND NOT EXISTS(SELECT session_id FROM mmc_identity.research_session_details GROUP BY session_id HAVING count(*)<>1)
UNION ALL
SELECT 'one_training_row_per_response',(SELECT count(*) FROM mmc_identity.research_training_answers)=(SELECT count(*) FROM mmc_research.training_responses)
UNION ALL
SELECT 'one_gameplay_row_per_encounter',(SELECT count(*) FROM mmc_identity.research_gameplay_encounters)=(SELECT count(*) FROM mmc_research.encounters)
UNION ALL
SELECT 'training_responses_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x->'source' ORDER BY (x->'source')->>'id') FROM jsonb_array_elements(d.training_lab_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.training_responses t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'knn_models_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x->'source' ORDER BY (x->'source')->>'id') FROM jsonb_array_elements(d.knn_model_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.knn_models t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'encounters_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x->'source' ORDER BY (x->'source')->>'id') FROM jsonb_array_elements(d.gameplay_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.encounters t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'prediction_explanations_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x->'source' ORDER BY (x->'source')->>'id') FROM jsonb_array_elements(d.prediction_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.prediction_explanations t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'activity_events_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x ORDER BY (x)->>'id') FROM jsonb_array_elements(d.activity_history_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.activity_events t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'session_results_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x->'source' ORDER BY (x->'source')->>'id') FROM jsonb_array_elements(d.final_results_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.session_results t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'feedback_records_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x ORDER BY (x)->>'id') FROM jsonb_array_elements(d.feedback_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.feedback_records t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'retraining_events_all_raw_fields_preserved',NOT EXISTS(SELECT 1 FROM d WHERE coalesce((SELECT jsonb_agg(x ORDER BY (x)->>'id') FROM jsonb_array_elements(d.retraining_data) x),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) FROM mmc_research.retraining_events t WHERE t.session_id=d.session_id),'[]'::jsonb))
UNION ALL
SELECT 'private_identity_and_session_metadata_preserved',NOT EXISTS(SELECT 1 FROM d JOIN mmc_research.research_sessions s ON s.id=d.session_id LEFT JOIN mmc_identity.session_identity i ON i.session_id=s.id WHERE d.session_metadata IS DISTINCT FROM to_jsonb(s) OR d.identity_data IS DISTINCT FROM to_jsonb(i))
UNION ALL
SELECT 'training_plan_all_fields_preserved',NOT EXISTS(SELECT 1 FROM d LEFT JOIN mmc_research.training_plans tp ON tp.session_id=d.session_id WHERE d.training_plan_data IS DISTINCT FROM to_jsonb(tp))
UNION ALL
SELECT 'neighbors_all_raw_fields_and_ranks_preserved',NOT EXISTS(SELECT 1 FROM d CROSS JOIN LATERAL jsonb_array_elements(d.prediction_data) p WHERE coalesce((SELECT jsonb_agg(n->'source' ORDER BY (n->'source'->>'rank')::integer,n->'source'->>'id') FROM jsonb_array_elements(p->'neighbors') n),'[]'::jsonb) IS DISTINCT FROM coalesce((SELECT jsonb_agg(to_jsonb(n) ORDER BY n.rank,n.id) FROM mmc_research.prediction_neighbors n WHERE n.session_id=d.session_id AND n.explanation_id=p->'source'->>'id'),'[]'::jsonb))
UNION ALL
SELECT 'actions_only_explicit_same_session_links',NOT EXISTS(SELECT 1 FROM mmc_identity.research_gameplay_encounters e CROSS JOIN LATERAL jsonb_array_elements(e.explicit_student_actions) a WHERE a->>'session_id' IS DISTINCT FROM e.session_id OR a->'metadata'->>'encounterId' IS DISTINCT FROM e.encounter_id OR a->>'event_type'<>'ui_action')
UNION ALL
SELECT 'historical_origin_not_reclassified',NOT EXISTS(SELECT 1 FROM mmc_identity.research_session_overview o JOIN mmc_research.research_sessions s ON s.id=o.session_id WHERE o.data_origin IS DISTINCT FROM s.data_origin)
UNION ALL
SELECT 'all_four_views_security_invoker',(SELECT count(*)=4 AND bool_and('security_invoker=true'=ANY(c.reloptions)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='mmc_identity' AND c.relname IN ('research_session_overview','research_session_details','research_training_answers','research_gameplay_encounters'))
UNION ALL
SELECT 'no_browser_or_ingest_read_grants',NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN (VALUES('anon'),('authenticated'),('service_role'),('mmc_research_ingest')) roles(role_name) WHERE n.nspname='mmc_identity' AND c.relname IN ('research_session_overview','research_session_details','research_training_answers','research_gameplay_encounters') AND has_table_privilege(roles.role_name,c.oid,'SELECT'))
UNION ALL
SELECT 'all_source_tables_forced_rls',(SELECT count(*)=12 AND bool_and(c.relrowsecurity AND c.relforcerowsecurity) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('mmc_research','mmc_identity') AND c.relkind='r');
