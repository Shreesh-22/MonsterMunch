-- PROPOSAL ONLY. NOT a deployment migration. No hosted installation is authorized yet.
-- Required before approved test-score deletion: old public score retries otherwise recreate removed entries.
-- Uses permanent, revoked server-only capability rows as submission-key tombstones; no public table or API.
CREATE FUNCTION mmc_ingestion.reject_deleted_leaderboard_submission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets b
  WHERE b.token_hash=NEW.submission_key_hash AND b.revoked_at IS NOT NULL
    AND b.approval_id='leaderboard-cleanup-deny') THEN
  RAISE EXCEPTION 'leaderboard_submission_revoked' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION mmc_ingestion.reject_deleted_leaderboard_submission() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER reject_deleted_leaderboard_submission BEFORE INSERT ON mmc_leaderboard.entries
FOR EACH ROW EXECUTE FUNCTION mmc_ingestion.reject_deleted_leaderboard_submission();
