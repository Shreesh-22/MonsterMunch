-- RESEARCHER ONLY: authorized SQL Editor/database session with identity-reader AND research-reader permissions.
SELECT i.session_id,i.first_name,i.last_name,i.recorded_at,s.data_origin
FROM mmc_identity.session_identity i JOIN mmc_research.research_sessions s ON s.id=i.session_id
ORDER BY i.recorded_at DESC NULLS LAST;

-- Exclude clearly labeled engineering checks from participant analysis.
-- SELECT * FROM public.final_game_results
-- WHERE session_id IN (SELECT id FROM mmc_research.research_sessions WHERE data_origin='participant');
-- Always filter/join on the full UUID, never names or short presentation labels.
