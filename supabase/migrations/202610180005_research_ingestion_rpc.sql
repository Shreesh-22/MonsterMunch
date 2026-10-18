-- Server-only atomic ingestion. No browser grants, new login, identity writes or collection activation.
BEGIN;
CREATE FUNCTION public.mmc_research_deliver(p_session_id text, p_key_hash text, p_payload_hash text, p_tables jsonb)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
 t text; row_data jsonb; cols text; vals text; received timestamptz; old_key text; old_payload text;
 allowed constant text[] := ARRAY['research_sessions','activity_events','training_plans','training_responses','knn_models','encounters','prediction_explanations','prediction_neighbors','session_results','feedback_records','retraining_events'];
BEGIN
 IF p_session_id IS NULL OR length(p_session_id) NOT BETWEEN 1 AND 200
 OR p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$'
 OR p_payload_hash IS NULL OR p_payload_hash !~ '^[0-9a-f]{64}$'
 OR jsonb_typeof(p_tables) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_tables) k WHERE NOT k=ANY(allowed))
 OR jsonb_array_length(p_tables->'research_sessions') IS DISTINCT FROM 1
 OR p_tables->'research_sessions'->0->>'id' IS DISTINCT FROM p_session_id
 OR p_tables->'research_sessions'->0->>'status' IS DISTINCT FROM 'completed'
 THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
 PERFORM set_config('mmc.authorized_session_id',p_session_id,true);
 PERFORM pg_advisory_xact_lock(hashtextextended('research:'||p_session_id,0));
 SELECT delivery_key_hash,payload_hash,received_at INTO old_key,old_payload,received
 FROM mmc_research.research_sessions WHERE id=p_session_id;
 IF FOUND THEN
  IF old_key IS DISTINCT FROM p_key_hash OR old_payload IS DISTINCT FROM p_payload_hash
  THEN RAISE EXCEPTION 'delivery_conflict' USING ERRCODE='23505'; END IF;
  RETURN received;
 END IF;
 FOREACH t IN ARRAY allowed LOOP
  IF jsonb_typeof(p_tables->t) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
  FOR row_data IN SELECT value FROM jsonb_array_elements(p_tables->t) LOOP
   IF jsonb_typeof(row_data) IS DISTINCT FROM 'object' OR (t<>'research_sessions' AND row_data->>'session_id' IS DISTINCT FROM p_session_id)
   THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
   IF t='research_sessions' THEN row_data=row_data||jsonb_build_object('delivery_key_hash',p_key_hash,'payload_hash',p_payload_hash); END IF;
   -- Only supplied columns are inserted, preserving database defaults and optional missing values.
   SELECT string_agg(format('%I',k),',' ORDER BY k), string_agg(format('r.%I',k),',' ORDER BY k) INTO cols,vals FROM jsonb_object_keys(row_data) k;
   IF cols IS NULL THEN RAISE EXCEPTION 'invalid_delivery' USING ERRCODE='22023'; END IF;
   EXECUTE format('INSERT INTO mmc_research.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::mmc_research.%I,$1) r',t,cols,vals,t) USING row_data;
  END LOOP;
 END LOOP;
 SELECT received_at INTO received FROM mmc_research.research_sessions WHERE id=p_session_id;
 RETURN received;
END;
$$;
-- The SECURITY DEFINER owner has session-scoped RLS and cannot read identities or bypass RLS.
-- Hosted postgres has ADMIN but SET=false on this role. Use a transaction-scoped
-- self-grant for ownership transfer, then remove only that self-grant.
GRANT mmc_research_ingest TO postgres WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA public TO mmc_research_ingest;
ALTER FUNCTION public.mmc_research_deliver(text,text,text,jsonb) OWNER TO mmc_research_ingest;
REVOKE CREATE ON SCHEMA public FROM mmc_research_ingest;
REVOKE mmc_research_ingest FROM postgres GRANTED BY CURRENT_USER;
REVOKE ALL ON FUNCTION public.mmc_research_deliver(text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_deliver(text,text,text,jsonb) TO service_role;
CREATE SCHEMA mmc_ingestion;
REVOKE ALL ON SCHEMA mmc_ingestion FROM PUBLIC,anon,authenticated;
CREATE TABLE mmc_ingestion.capability_budgets (
 token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 12)
);
ALTER TABLE mmc_ingestion.capability_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_ingestion.capability_budgets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON mmc_ingestion.capability_budgets FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.mmc_research_budget(p_token_hash text,p_expires_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE accepted boolean;
BEGIN
 IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' OR p_expires_at IS NULL
 OR p_expires_at<=now() OR p_expires_at>now()+interval '15 minutes' THEN RETURN false; END IF;
 DELETE FROM mmc_ingestion.capability_budgets WHERE expires_at<now();
 INSERT INTO mmc_ingestion.capability_budgets AS b VALUES(p_token_hash,p_expires_at,1)
 ON CONFLICT(token_hash) DO UPDATE SET attempts=b.attempts+1 WHERE b.attempts<12
 RETURNING true INTO accepted;
 RETURN coalesce(accepted,false);
END;
$$;
REVOKE ALL ON FUNCTION public.mmc_research_budget(text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_budget(text,timestamptz) TO service_role;
COMMIT;
