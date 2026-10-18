-- LOCAL ONLY: additive review of pending leaderboard deployment; original migration unchanged.
BEGIN;
-- Do not retain client/network correlation in permanent public score entries. Existing hashes are
-- NOT erased here: approve legacy retention cleanup separately, if any rows already exist remotely.
ALTER TABLE mmc_leaderboard.entries ALTER COLUMN client_hash DROP NOT NULL;
COMMENT ON COLUMN mmc_leaderboard.entries.client_hash IS 'Legacy operational hash, nullable. New submissions store NULL; rate limits use short-lived rate_events only.';
CREATE OR REPLACE FUNCTION public.mmc_leaderboard_submit(
  p_display_name text, p_score integer, p_correct integer, p_wrong integer, p_items integer, p_duration integer,
  p_submission_key_hash text, p_client_hash text)
RETURNS TABLE (entry_id uuid, rank bigint, duplicate boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid; v_dup boolean := false;
BEGIN
  -- Serialize this bounded public write RPC: rate counts and insert are one critical section.
  PERFORM pg_catalog.pg_advisory_xact_lock(735023104961::bigint);
  -- idempotency first: the same round re-sent (retry, refresh, flaky network) returns the original row
  SELECT e.id INTO v_id FROM mmc_leaderboard.entries e WHERE e.submission_key_hash = p_submission_key_hash;
  IF v_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM mmc_leaderboard.entries e WHERE e.id=v_id AND
      (e.display_name IS DISTINCT FROM p_display_name OR e.score IS DISTINCT FROM p_score OR
       e.correct_count IS DISTINCT FROM p_correct OR e.wrong_count IS DISTINCT FROM p_wrong OR
       e.items_completed IS DISTINCT FROM p_items OR e.duration_seconds IS DISTINCT FROM p_duration)) THEN
      RAISE EXCEPTION 'submission_conflict' USING ERRCODE='P0001';
    END IF;
    v_dup := true;
  ELSE
    IF p_client_hash IS NULL OR p_client_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_client' USING ERRCODE = '22023'; END IF;
    DELETE FROM mmc_leaderboard.rate_events WHERE created_at < now() - interval '2 days';
    IF (SELECT count(*) FROM mmc_leaderboard.rate_events r WHERE r.client_hash = p_client_hash AND r.created_at > now() - interval '1 hour') >= 20
       OR (SELECT count(*) FROM mmc_leaderboard.rate_events r WHERE r.client_hash = p_client_hash AND r.created_at > now() - interval '1 minute') >= 4
       OR (SELECT count(*) FROM mmc_leaderboard.rate_events r WHERE r.created_at > now() - interval '1 minute') >= 300 THEN
      RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO mmc_leaderboard.rate_events (client_hash) VALUES (p_client_hash);
    -- table CHECK constraints are the final word on format/plausibility (23514 check_violation on failure)
    INSERT INTO mmc_leaderboard.entries (display_name, score, correct_count, wrong_count, items_completed, duration_seconds, submission_key_hash, client_hash)
    VALUES (p_display_name, p_score, p_correct, p_wrong, p_items, p_duration, p_submission_key_hash, NULL)
    ON CONFLICT (submission_key_hash) DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN   -- lost a race with an identical concurrent submission
      SELECT e.id INTO v_id FROM mmc_leaderboard.entries e WHERE e.submission_key_hash = p_submission_key_hash; v_dup := true;
    END IF;
  END IF;
  RETURN QUERY
    SELECT v_id, (SELECT r.rank FROM (
        SELECT e.id, row_number() OVER (ORDER BY e.score DESC, e.correct_count DESC, e.items_completed DESC, e.created_at ASC, e.id ASC) AS rank
        FROM mmc_leaderboard.entries e) r WHERE r.id = v_id), v_dup;
END;
$$;
COMMIT;
