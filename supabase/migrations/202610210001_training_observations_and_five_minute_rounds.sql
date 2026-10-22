-- Additive observations only: no historical answer-key backfill, policy/role change or record deletion.
BEGIN;
ALTER TABLE mmc_research.training_responses
 ADD COLUMN ground_truth_label text CHECK (ground_truth_label IN ('food','not_food')),
 ADD COLUMN answer_correct boolean,
 ADD COLUMN attempt integer CHECK (attempt > 0),
 ADD CONSTRAINT training_answer_key_consistency CHECK (
  (ground_truth_label IS NULL AND answer_correct IS NULL) OR
  (ground_truth_label IS NOT NULL AND answer_correct IS NOT NULL AND
   answer_correct = (student_label = CASE ground_truth_label WHEN 'food' THEN 'food' ELSE 'non-food' END))
 );
COMMENT ON COLUMN mmc_research.training_responses.ground_truth_label IS 'Prospective answer key captured with the response; never replaces student_label. Historical rows remain NULL.';
COMMENT ON COLUMN mmc_research.training_responses.answer_correct IS 'Prospective student-label comparison with the captured answer key. NULL means uncollected, not incorrect.';
COMMENT ON COLUMN mmc_research.training_responses.attempt IS 'Recorded per-item answer attempt; presentation_order remains the unique per-response ordering key.';

-- Replace in place with the SAME column order/types/ACLs; append the new optional attempt field.
CREATE OR REPLACE VIEW public.training_lab_results WITH (security_invoker=true,security_barrier=true) AS
SELECT 'Session ' || left(md5(t.session_id),10) AS session,t.session_id,
 t.item_id AS training_item,t.presentation_order,
 CASE t.student_label WHEN 'food' THEN 'Food' WHEN 'non-food' THEN 'Not Food' END AS student_selected_label,
 CASE t.ground_truth_label WHEN 'food' THEN 'Food' WHEN 'not_food' THEN 'Not Food' END AS correct_label,
 t.answer_correct,t.response_seconds,t.response_time_basis AS timing_basis,
 t.features_displayed->>'smell' AS smell,t.features_displayed->>'texture' AS texture,
 t.features_displayed->>'softness' AS softness,t.features_displayed->>'color' AS color,t.features_displayed->>'shape' AS shape,
 t.presented_at,t.responded_at,t.attempt
FROM mmc_research.training_responses t;
COMMENT ON VIEW public.training_lab_results IS 'A2 - Primary research view. Actual response labels, captured answer key/correctness and per-item attempt. Historical answer keys remain NULL; zero-based presentation order and timing precision preserved.';
COMMENT ON COLUMN public.training_lab_results.correct_label IS 'Captured answer key displayed as Food/Not Food; NULL for historical or uncollected keys. Never a current-catalog lookup.';
COMMENT ON COLUMN public.training_lab_results.answer_correct IS 'Comparison of the original student label to the recorded answer key; historical NULLs preserved.';
COMMENT ON COLUMN public.training_lab_results.attempt IS 'Per-item attempt as recorded; NULL on older responses without this measurement.';
-- Existing restricted ACL is preserved by CREATE OR REPLACE; explicit assertions before commit.
DO $$BEGIN
 IF has_table_privilege('anon','public.training_lab_results','SELECT') OR has_table_privilege('authenticated','public.training_lab_results','SELECT') THEN RAISE EXCEPTION 'research view unexpectedly public'; END IF;
END$$;
-- Duration validation is widened compatibly: original 1..180-second entries remain valid.
ALTER TABLE mmc_leaderboard.entries DROP CONSTRAINT entries_duration_range;
ALTER TABLE mmc_leaderboard.entries ADD CONSTRAINT entries_duration_range CHECK (duration_seconds BETWEEN 1 AND 300);
COMMIT;
