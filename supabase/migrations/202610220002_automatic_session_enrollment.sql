-- Replace the unused supervised-period draft with automatic, write-only new-session enrollment.
-- No research/identity records are removed. Existing RLS policies and private-table grants stay unchanged.
BEGIN;
DO $$BEGIN IF EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE grant_kind='station' OR parent_station_hash IS NOT NULL) THEN RAISE EXCEPTION 'Unexpected station data: stop without cleanup'; END IF;END$$;
DROP FUNCTION public.mmc_research_register_station(text,text,text,timestamptz,text,text);
DROP FUNCTION public.mmc_research_station_session(text,text,text,text,timestamptz);
DROP FUNCTION public.mmc_research_check_station(text,text);
ALTER TABLE mmc_ingestion.capability_budgets DROP COLUMN parent_station_hash,DROP COLUMN collection_period_id,DROP COLUMN official_approval_reference;
ALTER TABLE mmc_ingestion.capability_budgets DROP CONSTRAINT capability_budgets_grant_kind_check,DROP CONSTRAINT capability_budgets_attempts_check;
ALTER TABLE mmc_ingestion.capability_budgets ADD CONSTRAINT capability_budgets_grant_kind_check CHECK(grant_kind IN ('session','limiter')),
 ADD CONSTRAINT capability_budgets_attempts_check CHECK(attempts>=0 AND ((grant_kind='session' AND attempts<=120) OR (grant_kind='limiter' AND attempts<=600))),
 ADD COLUMN enrollment_key_hash text CHECK(enrollment_key_hash IS NULL OR enrollment_key_hash ~ '^[0-9a-f]{64}$'),
 ADD COLUMN verification boolean NOT NULL DEFAULT false;
ALTER TABLE mmc_research.research_sessions ADD COLUMN data_origin text CHECK(data_origin IN ('participant','automated-verification'));
-- Existing scoped session UPDATE policy still applies; permit this server-derived metadata column only.
GRANT UPDATE(data_origin) ON mmc_research.research_sessions TO mmc_research_ingest;
COMMENT ON COLUMN mmc_research.research_sessions.data_origin IS 'Explicit source marker for prospective data; automated-verification records are engineering checks, not student research. Historical unknown values remain NULL.';
COMMENT ON COLUMN mmc_ingestion.capability_budgets.approval_id IS 'Legacy signed-capability authorization namespace. Does not assert institutional approval or consent. Participation is managed separately by the research team.';

CREATE OR REPLACE FUNCTION public.mmc_research_check_grant(p_token_hash text,p_session_id text,p_consume boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE g mmc_ingestion.capability_budgets;
BEGIN
 SELECT * INTO g FROM mmc_ingestion.capability_budgets WHERE token_hash=p_token_hash AND session_id=p_session_id FOR UPDATE;
 IF NOT FOUND OR g.grant_kind<>'session' OR g.revoked_at IS NOT NULL OR g.expires_at<=now() OR g.approval_id IS NULL THEN RETURN false; END IF;
 IF p_consume THEN IF g.attempts>=120 THEN RETURN false; END IF;UPDATE mmc_ingestion.capability_budgets SET attempts=attempts+1 WHERE token_hash=p_token_hash;END IF;RETURN true;
END;$$;

CREATE FUNCTION public.mmc_research_enroll(p_session_id text,p_enrollment_key_hash text,p_token_hash text,p_namespace text,p_expires_at timestamptz,p_rate_hash text,p_verification boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE bucket mmc_ingestion.capability_budgets;
BEGIN
 IF p_session_id IS NULL OR p_session_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR p_enrollment_key_hash IS NULL OR p_enrollment_key_hash !~ '^[0-9a-f]{64}$'
 OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' OR p_rate_hash IS NULL OR p_rate_hash !~ '^[0-9a-f]{64}$' OR coalesce(p_namespace,'')='' OR p_expires_at IS NULL OR p_expires_at<=now() OR p_expires_at>now()+interval '15 minutes' THEN RETURN false;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('automatic-enrollment:'||p_session_id,0));
 IF EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id AND revoked_at IS NOT NULL) THEN RETURN false;END IF;
 IF (EXISTS(SELECT 1 FROM mmc_research.research_sessions WHERE id=p_session_id) OR EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id))
 AND NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id AND enrollment_key_hash=p_enrollment_key_hash AND approval_id=p_namespace AND verification=coalesce(p_verification,false)) THEN RETURN false;END IF;
 INSERT INTO mmc_ingestion.capability_budgets(token_hash,expires_at,attempts,grant_kind) VALUES(p_rate_hash,date_trunc('hour',now())+interval '1 hour',0,'limiter') ON CONFLICT(token_hash) DO NOTHING;
 SELECT * INTO bucket FROM mmc_ingestion.capability_budgets WHERE token_hash=p_rate_hash FOR UPDATE;
 IF bucket.grant_kind<>'limiter' OR bucket.attempts>=600 THEN RETURN false;END IF;
 UPDATE mmc_ingestion.capability_budgets SET attempts=attempts+1 WHERE token_hash=p_rate_hash;
 INSERT INTO mmc_ingestion.capability_budgets(token_hash,expires_at,attempts,session_id,approval_id,issued_at,identity_allowed,enrollment_key_hash,verification)
 VALUES(p_token_hash,p_expires_at,0,p_session_id,p_namespace,now(),true,p_enrollment_key_hash,coalesce(p_verification,false));RETURN true;
END;$$;
REVOKE ALL ON FUNCTION public.mmc_research_enroll(text,text,text,text,timestamptz,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_enroll(text,text,text,text,timestamptz,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.mmc_research_save_identity(p_session_id text,p_token_hash text,p_first_name text,p_last_name text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_row mmc_identity.session_identity;
BEGIN
 IF NOT public.mmc_research_check_grant(p_token_hash,p_session_id,false) OR NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE token_hash=p_token_hash AND identity_allowed AND enrollment_key_hash IS NOT NULL) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501'; END IF;
 IF p_first_name IS NULL OR p_last_name IS NULL OR length(p_first_name) NOT BETWEEN 1 AND 30 OR length(p_last_name) NOT BETWEEN 1 AND 30 OR length(btrim(p_first_name))=0 OR length(btrim(p_last_name))=0 OR p_first_name ~ '[[:cntrl:]]' OR p_last_name ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'invalid_identity' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('identity:'||p_session_id,0));SELECT * INTO old_row FROM mmc_identity.session_identity WHERE session_id=p_session_id;
 IF FOUND THEN RETURN old_row.first_name IS NOT DISTINCT FROM p_first_name AND old_row.last_name IS NOT DISTINCT FROM p_last_name;END IF;
 INSERT INTO mmc_identity.session_identity(session_id,nickname,nickname_status,first_name,last_name,recorded_at) VALUES(p_session_id,NULL,'not_applicable',p_first_name,p_last_name,clock_timestamp());RETURN true;
END;$$;
CREATE OR REPLACE VIEW public.final_game_results WITH(security_invoker=true,security_barrier=true) AS
SELECT 'Session '||left(md5(r.session_id),10) AS session,r.session_id,
 row_number() OVER(PARTITION BY r.session_id ORDER BY r.completed_at,r.id) AS result_number,
 r.training_examples,r.items_encountered,r.total_predictions,r.correct AS correct_predictions,r.incorrect AS incorrect_predictions,
 r.accuracy AS accuracy_percent,r.score AS research_score,jsonb_array_length(r.confused_item_ids) AS confused_items,
 (SELECT string_agg(item,', ' ORDER BY ord) FROM jsonb_array_elements_text(r.confused_item_ids) WITH ORDINALITY AS items(item,ord)) AS confused_item_list,r.completed_at,
 (SELECT CASE WHEN jsonb_typeof(a.metadata->'gameScore')='number' AND a.metadata->>'gameScore' ~ '^-?[0-9]{1,8}$' THEN (a.metadata->>'gameScore')::integer ELSE NULL END FROM mmc_research.activity_events a WHERE a.session_id=r.session_id AND a.event_type='session_completed' AND a.occurred_at=r.completed_at ORDER BY a.id LIMIT 1) AS game_score
FROM mmc_research.session_results r;
COMMENT ON COLUMN public.final_game_results.game_score IS 'Actual arcade score captured in the completion event. NULL for historical/uncollected scores; research_score remains the separate schema-v1 correct-count score.';
COMMIT;
