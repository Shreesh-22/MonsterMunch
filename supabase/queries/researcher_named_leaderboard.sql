-- RESEARCHER ONLY: run in this project's SQL Editor as existing authorized postgres.
-- Save privately; never publish this query/results or expose it as a public RPC.
-- Rank every finished round using the SAME existing global ranking rules. No name-based grouping.
SELECT row_number() OVER(ORDER BY e.score DESC,e.correct_count DESC,e.items_completed DESC,e.created_at,e.id) AS "Rank",
 i.first_name AS "First Name",i.last_name AS "Last Name",
 CASE WHEN i.first_name IS NOT NULL AND i.last_name IS NOT NULL THEN i.first_name||' '||i.last_name END AS "Student Name",
 e.score AS "Game Points",e.research_session_id AS "Session UUID",e.research_round AS "Round",
 e.correct_count AS "Correct",e.items_completed AS "Items",e.created_at AS "Score Saved At",e.id AS "Leaderboard Entry ID"
FROM mmc_leaderboard.entries e
LEFT JOIN mmc_identity.session_identity i ON i.session_id=e.research_session_id
ORDER BY "Rank";
-- NULL names/UUIDs are historical unlinked entries or genuinely missing identity.
-- Never infer links from matching names, points, timestamps or pseudonyms.
