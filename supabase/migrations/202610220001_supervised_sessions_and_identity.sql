-- Restricted identity writes for newly enrolled supervised-computer sessions only.
-- No historical identity backfill, new tables, browser grants or policy changes.
BEGIN;
ALTER TABLE mmc_identity.session_identity
 ADD COLUMN first_name text CHECK (first_name IS NULL OR (length(first_name) BETWEEN 1 AND 30 AND length(btrim(first_name))>0 AND first_name !~ '[[:cntrl:]]')),
 ADD COLUMN last_name text CHECK (last_name IS NULL OR (length(last_name) BETWEEN 1 AND 30 AND length(btrim(last_name))>0 AND last_name !~ '[[:cntrl:]]')),
 ADD COLUMN recorded_at timestamptz,
 ADD CONSTRAINT identity_name_pair CHECK ((first_name IS NULL)=(last_name IS NULL));
COMMENT ON TABLE mmc_identity.session_identity IS 'C - Restricted name-to-session mapping. Exact entered names for eligible new supervised sessions; names never identify a unique person or appear in public research views.';
COMMENT ON COLUMN mmc_identity.session_identity.first_name IS 'Exact first-name input captured at creation, without trimming or normalization. Historical uncollected values remain NULL.';
COMMENT ON COLUMN mmc_identity.session_identity.last_name IS 'Exact last-name input captured at creation, without trimming or normalization. Historical uncollected values remain NULL.';
ALTER TABLE mmc_ingestion.capability_budgets
 ADD COLUMN grant_kind text NOT NULL DEFAULT 'session' CHECK (grant_kind IN ('session','station')),
 ADD COLUMN parent_station_hash text REFERENCES mmc_ingestion.capability_budgets(token_hash) ON DELETE RESTRICT,
 ADD COLUMN identity_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN collection_period_id text,
 ADD COLUMN official_approval_reference text;
COMMENT ON COLUMN mmc_ingestion.capability_budgets.approval_id IS 'Legacy technical signed-capability authorization namespace, not an institutional approval claim. Classroom collection_period_id and official_approval_reference are separate.';
CREATE INDEX capability_budgets_parent_station_idx ON mmc_ingestion.capability_budgets(parent_station_hash) WHERE parent_station_hash IS NOT NULL;

CREATE FUNCTION public.mmc_research_register_station(p_token_hash text,p_station_id text,p_approval_id text,p_expires_at timestamptz,p_consent_reference text,p_official_approval_reference text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_token_hash !~ '^[0-9a-f]{64}$' OR p_station_id !~ '^station:[0-9a-f-]{36}$' OR coalesce(p_approval_id,'')=''
 OR p_consent_reference !~ '^[A-Za-z0-9_-]{8,128}$' OR p_expires_at<=now() OR p_expires_at>now()+interval '8 hours' THEN RETURN false; END IF;
 IF p_token_hash IS NULL OR p_station_id IS NULL OR p_consent_reference IS NULL OR p_expires_at IS NULL THEN RETURN false; END IF;
 INSERT INTO mmc_ingestion.capability_budgets(token_hash,expires_at,attempts,session_id,approval_id,consent_reference,issued_at,grant_kind,collection_period_id,official_approval_reference)
 VALUES(p_token_hash,p_expires_at,0,p_station_id,p_approval_id,p_consent_reference,now(),'station',p_consent_reference,p_official_approval_reference);RETURN true;
END;$$;

CREATE FUNCTION public.mmc_research_check_station(p_token_hash text,p_station_id text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE token_hash=p_token_hash AND session_id=p_station_id AND grant_kind='station' AND revoked_at IS NULL AND expires_at>now());
$$;

CREATE FUNCTION public.mmc_research_station_session(p_station_hash text,p_action text,p_session_id text,p_token_hash text,p_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE station mmc_ingestion.capability_budgets;
BEGIN
 SELECT * INTO station FROM mmc_ingestion.capability_budgets WHERE token_hash=p_station_hash FOR UPDATE;
 IF NOT FOUND OR station.grant_kind<>'station' OR station.revoked_at IS NOT NULL OR station.expires_at<=now() OR station.attempts>=120 THEN RETURN false; END IF;
 IF p_action IS NULL OR p_action NOT IN ('issue','renew') OR p_session_id IS NULL OR p_session_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
 OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' OR p_expires_at IS NULL OR p_expires_at<=now() OR p_expires_at>now()+interval '15 minutes' OR p_expires_at>station.expires_at THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('research-grant:'||p_session_id,0));
 -- Lost-response retry may reissue only the SAME station's already eligible, nonrevoked session.
 IF p_action='issue' AND (EXISTS(SELECT 1 FROM mmc_research.research_sessions WHERE id=p_session_id) OR EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id))
 AND NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id AND parent_station_hash=p_station_hash AND revoked_at IS NULL) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id AND revoked_at IS NOT NULL) THEN RETURN false; END IF;
 IF p_action='renew' AND NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id AND parent_station_hash=p_station_hash AND revoked_at IS NULL) THEN RETURN false; END IF;
 INSERT INTO mmc_ingestion.capability_budgets(token_hash,expires_at,attempts,session_id,approval_id,consent_reference,issued_at,parent_station_hash,identity_allowed,collection_period_id,official_approval_reference)
 VALUES(p_token_hash,p_expires_at,0,p_session_id,station.approval_id,station.consent_reference,now(),p_station_hash,true,station.collection_period_id,station.official_approval_reference);
 UPDATE mmc_ingestion.capability_budgets SET attempts=attempts+1 WHERE token_hash=p_station_hash;
 RETURN true;
END;$$;

CREATE OR REPLACE FUNCTION public.mmc_research_check_grant(p_token_hash text,p_session_id text,p_consume boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE grant_row mmc_ingestion.capability_budgets;
BEGIN
 SELECT * INTO grant_row FROM mmc_ingestion.capability_budgets WHERE token_hash=p_token_hash AND session_id=p_session_id FOR UPDATE;
 IF NOT FOUND OR grant_row.grant_kind<>'session' OR grant_row.revoked_at IS NOT NULL OR grant_row.expires_at<=now() OR grant_row.approval_id IS NULL THEN RETURN false; END IF;
 IF grant_row.parent_station_hash IS NOT NULL AND NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets s WHERE s.token_hash=grant_row.parent_station_hash AND s.grant_kind='station' AND s.revoked_at IS NULL AND s.expires_at>now()) THEN RETURN false; END IF;
 IF p_consume THEN
  IF grant_row.attempts>=120 THEN RETURN false; END IF;
  UPDATE mmc_ingestion.capability_budgets SET attempts=attempts+1 WHERE token_hash=p_token_hash;
 END IF;RETURN true;
END;$$;

CREATE FUNCTION public.mmc_research_save_identity(p_session_id text,p_token_hash text,p_first_name text,p_last_name text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_row mmc_identity.session_identity;
BEGIN
 IF NOT public.mmc_research_check_grant(p_token_hash,p_session_id,false) OR NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE token_hash=p_token_hash AND identity_allowed AND parent_station_hash IS NOT NULL) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501'; END IF;
 IF p_first_name IS NULL OR p_last_name IS NULL OR length(p_first_name) NOT BETWEEN 1 AND 30 OR length(p_last_name) NOT BETWEEN 1 AND 30 OR length(btrim(p_first_name))=0 OR length(btrim(p_last_name))=0 OR p_first_name ~ '[[:cntrl:]]' OR p_last_name ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'invalid_identity' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('identity:'||p_session_id,0));
 SELECT * INTO old_row FROM mmc_identity.session_identity WHERE session_id=p_session_id;
 IF FOUND THEN RETURN old_row.first_name IS NOT DISTINCT FROM p_first_name AND old_row.last_name IS NOT DISTINCT FROM p_last_name; END IF;
 INSERT INTO mmc_identity.session_identity(session_id,nickname,nickname_status,first_name,last_name,recorded_at)
 VALUES(p_session_id,NULL,'not_applicable',p_first_name,p_last_name,clock_timestamp());RETURN true;
END;$$;
REVOKE ALL ON FUNCTION public.mmc_research_register_station(text,text,text,timestamptz,text,text),public.mmc_research_station_session(text,text,text,text,timestamptz),public.mmc_research_save_identity(text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_register_station(text,text,text,timestamptz,text,text),public.mmc_research_station_session(text,text,text,text,timestamptz),public.mmc_research_save_identity(text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.mmc_research_check_station(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_check_station(text,text) TO service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA mmc_identity FROM PUBLIC,anon,authenticated;
COMMIT;
