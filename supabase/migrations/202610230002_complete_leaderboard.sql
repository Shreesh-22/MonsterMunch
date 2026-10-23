-- Read-only presentation API. No changes to stored scores, identities, reports, writes or policies.
BEGIN;
CREATE FUNCTION mmc_leaderboard.game_alias(p_id uuid) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT (ARRAY['Brave','Clever','Cosmic','Curious','Daring','Friendly','Golden','Happy','Jolly','Lucky','Mighty','Nimble','Quick','Sunny','Swift','Witty'])[get_byte(uuid_send(p_id),0)%16+1]
 ||' '||(ARRAY['Otter','Panda','Falcon','Gecko','Lynx','Owl','Tiger','Comet','Fox','Koala','Puffin','Beaver','Dolphin','Lemur','Penguin','Badger'])[get_byte(uuid_send(p_id),1)%16+1]
 ||' '||upper(right(replace(p_id::text,'-',''),4));
$$;
REVOKE ALL ON FUNCTION mmc_leaderboard.game_alias(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.mmc_leaderboard_page(p_offset integer DEFAULT 0,p_limit integer DEFAULT 25,p_version text DEFAULT NULL,p_entry uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH ranked AS MATERIALIZED (
  SELECT e.id,e.score,e.correct_count,e.items_completed,e.created_at,
  row_number() OVER(ORDER BY e.score DESC,e.correct_count DESC,e.items_completed DESC,e.created_at,e.id) AS rank
  FROM mmc_leaderboard.entries e
 ),meta AS (
  SELECT count(*) AS total,md5(coalesce(jsonb_agg(jsonb_build_array(id,score,correct_count,items_completed,created_at) ORDER BY id)::text,'[]')) AS version FROM ranked
 )
 SELECT jsonb_build_object('total',m.total,'version',m.version,
  'changed',p_version IS NOT NULL AND p_version<>m.version,
  'rows',CASE WHEN p_version IS NOT NULL AND p_version<>m.version THEN '[]'::jsonb ELSE coalesce((
   SELECT jsonb_agg(jsonb_build_object('rank',r.rank,'display_name',mmc_leaderboard.game_alias(r.id),'score',r.score,'correct_count',r.correct_count,'items_completed',r.items_completed,'is_you',coalesce(r.id=p_entry,false)) ORDER BY r.rank)
   FROM ranked r WHERE r.rank>greatest(coalesce(p_offset,0),0)::bigint AND r.rank<=greatest(coalesce(p_offset,0),0)::bigint+least(greatest(coalesce(p_limit,25),1),100)
  ),'[]'::jsonb) END,
  'own',(SELECT jsonb_build_object('rank',r.rank,'display_name',mmc_leaderboard.game_alias(r.id),'score',r.score,'correct_count',r.correct_count,'items_completed',r.items_completed,'is_you',true) FROM ranked r WHERE r.id=p_entry)
 ) FROM meta m;
$$;
REVOKE ALL ON FUNCTION public.mmc_leaderboard_page(integer,integer,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_page(integer,integer,text,uuid) TO anon,authenticated,service_role;
COMMENT ON FUNCTION public.mmc_leaderboard_page(integer,integer,text,uuid) IS 'Complete public rankings in bounded pages, with version-checked incremental reads. Aliases depend only on public leaderboard entry randomness, never research identity. No overall top-N limit.';
COMMIT;
