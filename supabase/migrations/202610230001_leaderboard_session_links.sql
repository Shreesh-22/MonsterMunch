-- Additive private association only. Existing public RPC shape and all research reports remain unchanged.
BEGIN;
ALTER TABLE mmc_leaderboard.entries
 ADD COLUMN research_session_id text REFERENCES mmc_research.research_sessions(id) ON DELETE SET NULL,
 ADD COLUMN research_round integer CHECK(research_round>=0),
 ADD CONSTRAINT entries_session_round_pair CHECK(research_session_id IS NULL OR research_round IS NOT NULL);
CREATE UNIQUE INDEX entries_session_round_unique ON mmc_leaderboard.entries(research_session_id,research_round)
 WHERE research_session_id IS NOT NULL;
COMMENT ON COLUMN mmc_leaderboard.entries.research_session_id IS 'Private, existing session-capability verified UUID association. Never returned by the public top RPC. Historical entries remain NULL without proof.';
CREATE FUNCTION public.mmc_leaderboard_submit_linked(
 p_display_name text,p_score integer,p_correct integer,p_wrong integer,p_items integer,p_duration integer,
 p_submission_key_hash text,p_client_hash text,p_session_id text,p_round integer,p_token_hash text)
RETURNS TABLE(entry_id uuid,rank bigint,duplicate boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid; v_rank bigint; v_dup boolean;
BEGIN
 IF p_session_id IS NULL OR p_round IS NULL OR p_round<0 OR
 NOT public.mmc_research_check_grant(p_token_hash,p_session_id,false) THEN
  RAISE EXCEPTION 'session_not_authorized' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM mmc_research.research_sessions WHERE id=p_session_id) THEN
  RAISE EXCEPTION 'session_not_synced' USING ERRCODE='P0001';
 END IF;
 -- Same lock as the existing submission function: serialize rate limits and round deduplication.
 PERFORM pg_catalog.pg_advisory_xact_lock(735023104961::bigint);
 SELECT e.id INTO v_id FROM mmc_leaderboard.entries e WHERE e.research_session_id=p_session_id AND e.research_round=p_round;
 IF v_id IS NOT NULL THEN
  IF EXISTS(SELECT 1 FROM mmc_leaderboard.entries e WHERE e.id=v_id AND
   (e.score IS DISTINCT FROM p_score OR e.correct_count IS DISTINCT FROM p_correct OR
    e.wrong_count IS DISTINCT FROM p_wrong OR e.items_completed IS DISTINCT FROM p_items OR e.duration_seconds IS DISTINCT FROM p_duration)) THEN
   RAISE EXCEPTION 'submission_conflict' USING ERRCODE='P0001';
  END IF;
  RETURN QUERY SELECT v_id,r.rank,true FROM (
   SELECT e.id,row_number() OVER(ORDER BY e.score DESC,e.correct_count DESC,e.items_completed DESC,e.created_at,e.id) rank FROM mmc_leaderboard.entries e
  ) r WHERE r.id=v_id;RETURN;
 END IF;
 SELECT r.entry_id,r.rank,r.duplicate INTO v_id,v_rank,v_dup FROM public.mmc_leaderboard_submit(
  p_display_name,p_score,p_correct,p_wrong,p_items,p_duration,p_submission_key_hash,p_client_hash) r;
 IF EXISTS(SELECT 1 FROM mmc_leaderboard.entries e WHERE e.id=v_id AND e.research_session_id IS NOT NULL AND
  (e.research_session_id<>p_session_id OR e.research_round<>p_round)) THEN
  RAISE EXCEPTION 'submission_conflict' USING ERRCODE='P0001';
 END IF;
 UPDATE mmc_leaderboard.entries SET research_session_id=p_session_id,research_round=p_round WHERE id=v_id AND research_session_id IS NULL;
 RETURN QUERY SELECT v_id,v_rank,v_dup;
END;$$;
REVOKE ALL ON FUNCTION public.mmc_leaderboard_submit_linked(text,integer,integer,integer,integer,integer,text,text,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_submit_linked(text,integer,integer,integer,integer,integer,text,text,text,integer,text) TO service_role;
COMMIT;
