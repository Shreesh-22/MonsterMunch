-- Checkpoint delivery + revocable session grants; preserve the existing fifteen tables.
BEGIN;
ALTER TABLE mmc_research.research_sessions
 ADD COLUMN sync_sequence integer NOT NULL DEFAULT 0 CHECK (sync_sequence BETWEEN 0 AND 256),
 ADD COLUMN sync_receipts jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(sync_receipts)='object'),
 ADD COLUMN last_received_at timestamptz;
ALTER TABLE mmc_ingestion.capability_budgets
 ADD COLUMN session_id text,
 ADD COLUMN approval_id text,
 ADD COLUMN consent_reference text,
 ADD COLUMN issued_at timestamptz,
 ADD COLUMN revoked_at timestamptz;
ALTER TABLE mmc_ingestion.capability_budgets DROP CONSTRAINT capability_budgets_attempts_check;
ALTER TABLE mmc_ingestion.capability_budgets ADD CONSTRAINT capability_budgets_attempts_check CHECK (attempts BETWEEN 0 AND 120);
CREATE INDEX capability_budgets_session_idx ON mmc_ingestion.capability_budgets(session_id);

CREATE FUNCTION public.mmc_research_manage_grant(p_action text,p_token_hash text,p_session_id text,p_approval_id text,p_expires_at timestamptz,p_consent_reference text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_action='revoke' THEN
  UPDATE mmc_ingestion.capability_budgets SET revoked_at=now() WHERE session_id=p_session_id AND approval_id=p_approval_id;
  RETURN FOUND;
 END IF;
 IF p_action NOT IN ('issue','renew') OR p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$'
 OR p_session_id IS NULL OR length(p_session_id) NOT BETWEEN 1 AND 200 OR coalesce(p_approval_id,'')=''
 OR p_consent_reference IS NULL OR p_consent_reference !~ '^[A-Za-z0-9_-]{8,128}$'
 OR p_expires_at IS NULL OR p_expires_at<=now() OR p_expires_at>now()+interval '15 minutes' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('research-grant:'||p_session_id,0));
 IF p_action='issue' AND (EXISTS(SELECT 1 FROM mmc_research.research_sessions WHERE id=p_session_id)
 OR EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id)) THEN RETURN false; END IF;
 IF p_action='renew' AND NOT EXISTS(SELECT 1 FROM mmc_ingestion.capability_budgets WHERE session_id=p_session_id AND approval_id=p_approval_id AND consent_reference=p_consent_reference AND revoked_at IS NULL) THEN RETURN false; END IF;
 INSERT INTO mmc_ingestion.capability_budgets(token_hash,expires_at,attempts,session_id,approval_id,consent_reference,issued_at)
 VALUES(p_token_hash,p_expires_at,0,p_session_id,p_approval_id,p_consent_reference,now());
 RETURN true;
END;$$;

CREATE FUNCTION public.mmc_research_check_grant(p_token_hash text,p_session_id text,p_consume boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE grant_row mmc_ingestion.capability_budgets;
BEGIN
 SELECT * INTO grant_row FROM mmc_ingestion.capability_budgets WHERE token_hash=p_token_hash AND session_id=p_session_id FOR UPDATE;
 IF NOT FOUND OR grant_row.revoked_at IS NOT NULL OR grant_row.expires_at<=now() OR grant_row.approval_id IS NULL THEN RETURN false; END IF;
 IF p_consume THEN
  IF grant_row.attempts>=120 THEN RETURN false; END IF;
  UPDATE mmc_ingestion.capability_budgets SET attempts=attempts+1 WHERE token_hash=p_token_hash;
 END IF;
 RETURN true;
END;$$;
REVOKE ALL ON FUNCTION public.mmc_research_manage_grant(text,text,text,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.mmc_research_check_grant(text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_manage_grant(text,text,text,text,timestamptz,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mmc_research_check_grant(text,text,boolean) TO service_role,mmc_research_ingest;

-- Existing scoped SELECT/INSERT rules stay unchanged. Only lifecycle tables need scoped UPDATE.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['training_plans','encounters','session_results','retraining_events'] LOOP
  EXECUTE format('CREATE POLICY ingest_update_scoped ON mmc_research.%I FOR UPDATE TO mmc_research_ingest USING (session_id=nullif(current_setting(''mmc.authorized_session_id'',true),'''')) WITH CHECK (session_id=nullif(current_setting(''mmc.authorized_session_id'',true),''''))',t);
 END LOOP;
END;$$;
GRANT UPDATE ON mmc_research.training_plans,mmc_research.encounters,mmc_research.session_results,mmc_research.retraining_events TO mmc_research_ingest;
GRANT UPDATE(sync_sequence,sync_receipts,last_received_at) ON mmc_research.research_sessions TO mmc_research_ingest;

CREATE FUNCTION public.mmc_research_sync(p_session_id text,p_sequence integer,p_key_hash text,p_payload_hash text,p_token_hash text,p_tables jsonb)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 t text; row_data jsonb; cols text; vals text; updates text; pk text; existing jsonb; typed jsonb; received timestamptz:=clock_timestamp();
 seq integer; receipts jsonb; old_receipt jsonb; column_key text;
 allowed constant text[]:=ARRAY['research_sessions','activity_events','training_plans','training_responses','knn_models','encounters','prediction_explanations','prediction_neighbors','session_results','feedback_records','retraining_events'];
BEGIN
 IF NOT public.mmc_research_check_grant(p_token_hash,p_session_id,false) THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501'; END IF;
 IF p_sequence IS NULL OR p_sequence NOT BETWEEN 1 AND 256 OR p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$'
 OR p_payload_hash IS NULL OR p_payload_hash !~ '^[0-9a-f]{64}$' OR jsonb_typeof(p_tables) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_tables) k WHERE NOT k=ANY(allowed))
 OR jsonb_array_length(p_tables->'research_sessions') IS DISTINCT FROM 1
 OR p_tables->'research_sessions'->0->>'id' IS DISTINCT FROM p_session_id
 THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
 PERFORM set_config('mmc.authorized_session_id',p_session_id,true);
 PERFORM pg_advisory_xact_lock(hashtextextended('research:'||p_session_id,0));
 SELECT sync_sequence,sync_receipts INTO seq,receipts FROM mmc_research.research_sessions WHERE id=p_session_id;
 seq:=coalesce(seq,0);receipts:=coalesce(receipts,'{}');old_receipt:=receipts->p_key_hash;
 IF old_receipt IS NOT NULL THEN
  IF old_receipt->>'payload_hash' IS DISTINCT FROM p_payload_hash OR (old_receipt->>'sequence')::integer<>p_sequence THEN RAISE EXCEPTION 'delivery_conflict' USING ERRCODE='23505'; END IF;
  RETURN (old_receipt->>'received_at')::timestamptz;
 END IF;
 IF p_sequence<>seq+1 THEN RAISE EXCEPTION 'delivery_out_of_order' USING ERRCODE='23505'; END IF;
 FOREACH t IN ARRAY allowed LOOP
  IF jsonb_typeof(p_tables->t) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
  FOR row_data IN SELECT value FROM jsonb_array_elements(p_tables->t) LOOP
   IF jsonb_typeof(row_data) IS DISTINCT FROM 'object' OR (t<>'research_sessions' AND row_data->>'session_id' IS DISTINCT FROM p_session_id)
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(row_data) key WHERE key IN ('sync_sequence','sync_receipts','last_received_at','received_at','delivery_key_hash','payload_hash'))
   THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
   pk:=CASE WHEN t='training_plans' THEN 'session_id' ELSE 'id' END;
   EXECUTE format('SELECT to_jsonb(r) FROM mmc_research.%I r WHERE %I=$1',t,pk) INTO existing USING row_data->>pk;
   EXECUTE format('SELECT to_jsonb(r) FROM jsonb_populate_record(NULL::mmc_research.%I,$1) r',t) INTO typed USING row_data;
   IF existing IS NOT NULL THEN
    IF t IN ('activity_events','training_responses','knn_models','prediction_explanations','prediction_neighbors','feedback_records')
    OR (t='session_results' AND existing->>'completed_at' IS NOT NULL) THEN
     FOR column_key IN SELECT jsonb_object_keys(row_data) LOOP
      IF existing->column_key IS DISTINCT FROM typed->column_key THEN RAISE EXCEPTION 'immutable_record_conflict' USING ERRCODE='23505'; END IF;
     END LOOP;
     CONTINUE;
    END IF;
    IF t='encounters' AND existing->>'resolved_at' IS NOT NULL AND typed->>'resolved_at' IS NULL THEN RAISE EXCEPTION 'encounter_regression' USING ERRCODE='23505'; END IF;
    SELECT string_agg(format('%I=r.%I',key,key),',' ORDER BY key) INTO updates FROM jsonb_object_keys(row_data) key WHERE key NOT IN ('id','session_id','schema_version','started_at','started_at_status','first_observed_at','activity_coverage');
    IF updates IS NOT NULL THEN EXECUTE format('UPDATE mmc_research.%I target SET %s FROM jsonb_populate_record(NULL::mmc_research.%I,$1) r WHERE target.%I=$2',t,updates,t,pk) USING row_data,row_data->>pk; END IF;
   ELSE
    SELECT string_agg(format('%I',key),',' ORDER BY key),string_agg(format('r.%I',key),',' ORDER BY key) INTO cols,vals FROM jsonb_object_keys(row_data) key;
    EXECUTE format('INSERT INTO mmc_research.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::mmc_research.%I,$1) r',t,cols,vals,t) USING row_data;
   END IF;
  END LOOP;
 END LOOP;
 UPDATE mmc_research.research_sessions SET sync_sequence=p_sequence,last_received_at=received,
 sync_receipts=receipts||jsonb_build_object(p_key_hash,jsonb_build_object('sequence',p_sequence,'payload_hash',p_payload_hash,'received_at',received)) WHERE id=p_session_id;
 RETURN received;
END;$$;
-- Revoke Supabase default EXECUTE grants BEFORE transferring to the restricted owner.
REVOKE ALL ON FUNCTION public.mmc_research_sync(text,integer,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_sync(text,integer,text,text,text,jsonb) TO service_role;
GRANT mmc_research_ingest TO postgres WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA public TO mmc_research_ingest;
ALTER FUNCTION public.mmc_research_sync(text,integer,text,text,text,jsonb) OWNER TO mmc_research_ingest;
REVOKE CREATE ON SCHEMA public FROM mmc_research_ingest;
REVOKE mmc_research_ingest FROM postgres GRANTED BY CURRENT_USER;
COMMIT;
