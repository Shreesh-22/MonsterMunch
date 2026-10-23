-- Approved, prospective public display snapshots. No historical names are backfilled.
BEGIN;
ALTER TABLE mmc_leaderboard.entries
 ADD COLUMN public_display_name text CHECK(length(public_display_name) BETWEEN 3 AND 61 AND public_display_name !~ '[[:cntrl:]]'),
 ADD COLUMN display_permission_id uuid,
 ADD COLUMN display_permission_not_before timestamptz,
 ADD COLUMN display_published_at timestamptz,
 ADD CONSTRAINT entries_public_name_permission CHECK (
  (public_display_name IS NULL AND display_permission_id IS NULL AND display_permission_not_before IS NULL AND display_published_at IS NULL) OR
  (public_display_name IS NOT NULL AND display_permission_id IS NOT NULL AND display_permission_not_before IS NOT NULL AND display_published_at IS NOT NULL AND research_session_id IS NOT NULL));
COMMENT ON COLUMN mmc_leaderboard.entries.public_display_name IS 'Separately approved public snapshot, copied by the server from exact private session identity only for prospectively eligible sessions. NULL retains the alias.';
CREATE FUNCTION public.mmc_leaderboard_publish_name(p_entry uuid,p_session_id text,p_round integer,p_token_hash text,p_permission_id uuid,p_not_before timestamptz)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_first text;v_last text;v_enrolled timestamptz;v_existing text;
BEGIN
 IF p_permission_id IS NULL OR p_not_before IS NULL OR p_not_before>clock_timestamp() OR
 public.mmc_research_check_grant(p_token_hash,p_session_id,false) IS NOT TRUE THEN
  RAISE EXCEPTION 'session_not_authorized' USING ERRCODE='42501';
 END IF;
 -- Earliest SERVER enrollment, not a client timestamp or a renewed capability.
 SELECT min(issued_at) INTO v_enrolled FROM mmc_ingestion.capability_budgets
 WHERE session_id=p_session_id AND grant_kind='session' AND enrollment_key_hash IS NOT NULL;
 IF v_enrolled IS NULL OR v_enrolled<p_not_before THEN RETURN 'ineligible'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(735023104961::bigint);
 SELECT public_display_name INTO v_existing FROM mmc_leaderboard.entries
 WHERE id=p_entry AND research_session_id=p_session_id AND research_round=p_round FOR UPDATE;
 IF NOT FOUND THEN RETURN 'pending'; END IF;
 IF v_existing IS NOT NULL THEN RETURN 'published'; END IF;
 SELECT first_name,last_name INTO v_first,v_last FROM mmc_identity.session_identity WHERE session_id=p_session_id;
 IF v_first IS NULL OR v_last IS NULL THEN RETURN 'pending'; END IF;
 UPDATE mmc_leaderboard.entries SET public_display_name=v_first||' '||v_last,
 display_permission_id=p_permission_id,display_permission_not_before=p_not_before,display_published_at=clock_timestamp()
 WHERE id=p_entry;
 RETURN 'published';
END;$$;
REVOKE ALL ON FUNCTION public.mmc_leaderboard_publish_name(uuid,text,integer,text,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_publish_name(uuid,text,integer,text,uuid,timestamptz) TO service_role;
COMMENT ON FUNCTION public.mmc_leaderboard_publish_name(uuid,text,integer,text,uuid,timestamptz) IS 'Service-only publication after Edge-verified write-only device permission plus existing session capability. Never returns identity data.';
CREATE OR REPLACE FUNCTION public.mmc_leaderboard_page(p_offset integer DEFAULT 0,p_limit integer DEFAULT 25,p_version text DEFAULT NULL,p_entry uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH ranked AS MATERIALIZED (
  SELECT e.id,e.score,e.correct_count,e.items_completed,e.created_at,coalesce(e.public_display_name,mmc_leaderboard.game_alias(e.id)) AS public_name,
  row_number() OVER(ORDER BY e.score DESC,e.correct_count DESC,e.items_completed DESC,e.created_at,e.id) AS rank
  FROM mmc_leaderboard.entries e
 ),meta AS (
  SELECT count(*) AS total,md5(coalesce(jsonb_agg(jsonb_build_array(id,score,correct_count,items_completed,created_at,public_name) ORDER BY id)::text,'[]')) AS version FROM ranked
 )
 SELECT jsonb_build_object('total',m.total,'version',m.version,
  'changed',p_version IS NOT NULL AND p_version<>m.version,
  'rows',CASE WHEN p_version IS NOT NULL AND p_version<>m.version THEN '[]'::jsonb ELSE coalesce((
   SELECT jsonb_agg(jsonb_build_object('rank',r.rank,'display_name',r.public_name,'score',r.score,'correct_count',r.correct_count,'items_completed',r.items_completed,'is_you',coalesce(r.id=p_entry,false)) ORDER BY r.rank)
   FROM ranked r WHERE r.rank>greatest(coalesce(p_offset,0),0)::bigint AND r.rank<=greatest(coalesce(p_offset,0),0)::bigint+least(greatest(coalesce(p_limit,25),1),100)
  ),'[]'::jsonb) END,
  'own',(SELECT jsonb_build_object('rank',r.rank,'display_name',r.public_name,'score',r.score,'correct_count',r.correct_count,'items_completed',r.items_completed,'is_you',true) FROM ranked r WHERE r.id=p_entry)
 ) FROM meta m;
$$;
REVOKE ALL ON FUNCTION public.mmc_leaderboard_page(integer,integer,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_page(integer,integer,text,uuid) TO anon,authenticated,service_role;
COMMENT ON FUNCTION public.mmc_leaderboard_page(integer,integer,text,uuid) IS 'Complete public rankings: separately approved display snapshots or generated aliases. No public read joins private identities. Version includes display name changes.';
COMMIT;
