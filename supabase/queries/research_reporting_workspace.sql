-- RESEARCHER ONLY. Run one numbered SELECT at a time in Supabase SQL Editor as postgres
-- or an already-authorized database role with BOTH research-reader and identity-reader privileges.
-- These are ordinary live views: no REFRESH, upload button or materialization step.

-- 1. One row per session, including incomplete, engineering and historical/unclassified records.
SELECT * FROM mmc_identity.research_session_overview
ORDER BY session_started_at DESC NULLS LAST,session_id;

-- 2. Find a person. Names are filters, never unique identifiers or authorization.
SELECT * FROM mmc_identity.research_session_overview
WHERE student_first_name ILIKE 'REPLACE_FIRST_NAME' AND student_last_name ILIKE 'REPLACE_LAST_NAME'
ORDER BY session_started_at DESC NULLS LAST,session_id;

-- 3. Complete single-session report. Replace the UUID; do not truncate JSON/text for export.
SELECT * FROM mmc_identity.research_session_details
WHERE session_id='REPLACE_WITH_FULL_SESSION_UUID';

-- 4. Item-level Training Lab CSV (all attempts, original order and raw fields).
SELECT * FROM mmc_identity.research_training_answers
WHERE session_id='REPLACE_WITH_FULL_SESSION_UUID'
ORDER BY training_sequence,training_response_id;

-- 5. Item-level encounter CSV. One row/encounter; every prediction/neighbor is nested.
SELECT * FROM mmc_identity.research_gameplay_encounters
WHERE session_id='REPLACE_WITH_FULL_SESSION_UUID'
ORDER BY encounter_sequence,encounter_id;

-- 6. Read nested prediction/neighbor data with indentation, without changing numeric precision.
SELECT session_id,jsonb_pretty(prediction_data) AS predictions_and_ranked_neighbors
FROM mmc_identity.research_session_details WHERE session_id='REPLACE_WITH_FULL_SESSION_UUID';

-- 7. Complete report as one JSON value (export intact, not through a spreadsheet cell editor).
SELECT to_jsonb(d) AS complete_research_record
FROM mmc_identity.research_session_details d WHERE session_id='REPLACE_WITH_FULL_SESSION_UUID';

-- For source filtering add: WHERE data_origin='participant' to the overview query.
-- The marker identifies normal enrollment, NOT independently verified consent.
-- NULL means unknown source; automated-verification is engineering data. Keep these distinctions.
