-- Monster Munch City — global leaderboard (additive; UX phase 2, Oct 2026).
--
-- Isolated from research: new schema mmc_leaderboard only. Nothing in mmc_research / mmc_identity, their roles,
-- grants or policies is read, altered or referenced. No research data is stored here.
--
-- Access model (least privilege):
--   * Browsers (anon / authenticated) get NO table access and NO schema usage. RLS is enabled and forced with no
--     policies, so even an accidental grant would expose nothing.
--   * Reads: public.mmc_leaderboard_top(...) — SECURITY DEFINER, returns ONLY rank, display name, score, correct,
--     items (and whether a row is the caller's own entry). EXECUTE: anon, authenticated, service_role.
--   * Writes: public.mmc_leaderboard_submit(...) — SECURITY DEFINER, validates, rate-limits and is idempotent.
--     EXECUTE: service_role ONLY. It is called by the Edge Function `mmc-leaderboard-submit`, which holds the
--     service-role key server-side; the browser never sees that key and cannot call this function itself.
--
-- Privacy: the public name is "First L." (first name + last initial), formatted and re-validated server-side.
-- Full names, research session ids and IP addresses are never stored. `submission_key_hash` is SHA-256 of a
-- random per-round key (idempotency only); `client_hash` is an HMAC of the caller's IP with a server secret,
-- kept only for rate limiting and pruned after 2 days.
--
-- Honest limitation: the game runs entirely in the browser, so the server cannot prove a score was earned.
-- These checks reject malformed, impossible and implausible results and slow down abuse; they are not anti-cheat.

BEGIN;

CREATE SCHEMA mmc_leaderboard;
REVOKE ALL ON SCHEMA mmc_leaderboard FROM PUBLIC;
COMMENT ON SCHEMA mmc_leaderboard IS 'Monster Munch City public leaderboard. Separate from mmc_research/mmc_identity. No browser grants; access only through public.mmc_leaderboard_top/_submit.';

CREATE TABLE mmc_leaderboard.entries (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name        text        NOT NULL,
  score               integer     NOT NULL,
  correct_count       integer     NOT NULL,
  wrong_count         integer     NOT NULL,
  items_completed     integer     NOT NULL,
  duration_seconds    integer     NOT NULL,
  submission_key_hash text        NOT NULL,
  client_hash         text        NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entries_submission_key_unique UNIQUE (submission_key_hash),
  CONSTRAINT entries_key_hash_format   CHECK (submission_key_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT entries_client_hash_format CHECK (client_hash ~ '^[0-9a-f]{64}$'),
  -- "First L." — 1–16 character first name (letters, space, hyphen, apostrophe), a space, one initial and a dot
  CONSTRAINT entries_display_name_format CHECK (
    char_length(display_name) BETWEEN 4 AND 20
    AND display_name ~ '^[^[:digit:][:space:][:punct:]][^[:digit:]<>@/\\:;{}"_#%&*=+|~^$!?()\[\],.]{0,15} [^[:digit:][:space:][:punct:]]\.$'),
  CONSTRAINT entries_counts_range CHECK (correct_count BETWEEN 0 AND 23 AND wrong_count BETWEEN 0 AND 23 AND items_completed BETWEEN 0 AND 23),
  CONSTRAINT entries_counts_add_up CHECK (correct_count + wrong_count = items_completed),
  -- the game's scoring rule: +100 for each correct decision, −50 for each wrong one
  CONSTRAINT entries_score_rule CHECK (score = 100 * correct_count - 50 * wrong_count),
  -- 80-second rounds (older saved rounds: 120 s), plus a little slack for clock rounding
  CONSTRAINT entries_duration_range CHECK (duration_seconds BETWEEN 1 AND 125),
  -- every decision takes several seconds of walking + thinking; >1 item per 2 s is not possible in the game
  CONSTRAINT entries_items_plausible CHECK (items_completed <= 1 + duration_seconds / 2)
);
COMMENT ON TABLE mmc_leaderboard.entries IS 'One row per finished challenge round. Public fields: display_name, score, correct_count, items_completed. No full names, no research ids, no IPs.';

-- ranking order = the game's local leaderboard rules: score, correct, items (desc), then earliest result
CREATE INDEX entries_rank_idx ON mmc_leaderboard.entries (score DESC, correct_count DESC, items_completed DESC, created_at ASC, id ASC);

CREATE TABLE mmc_leaderboard.rate_events (
  id          bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_hash text        NOT NULL CHECK (client_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rate_events_client_idx ON mmc_leaderboard.rate_events (client_hash, created_at DESC);
CREATE INDEX rate_events_time_idx ON mmc_leaderboard.rate_events (created_at);
COMMENT ON TABLE mmc_leaderboard.rate_events IS 'Submission attempts per hashed client, for rate limiting only. Pruned after 2 days.';

ALTER TABLE mmc_leaderboard.entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_leaderboard.entries FORCE ROW LEVEL SECURITY;
ALTER TABLE mmc_leaderboard.rate_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_leaderboard.rate_events FORCE ROW LEVEL SECURITY;
-- Deliberately no policies: no role other than the table owner (used only inside the two functions below) can
-- read or write rows.
REVOKE ALL ON ALL TABLES IN SCHEMA mmc_leaderboard FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mmc_leaderboard FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA mmc_leaderboard FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA mmc_leaderboard FROM anon, authenticated';
  END IF;
END $$;

-- FORCE RLS also binds the owner, so the SECURITY DEFINER functions need owner-only policies to do their work.
-- Policies are scoped to the table owner role, never to anon/authenticated.
DO $$
DECLARE owner_role text := (SELECT tableowner FROM pg_tables WHERE schemaname = 'mmc_leaderboard' AND tablename = 'entries');
BEGIN
  EXECUTE format('CREATE POLICY owner_all ON mmc_leaderboard.entries FOR ALL TO %I USING (true) WITH CHECK (true)', owner_role);
  EXECUTE format('CREATE POLICY owner_all ON mmc_leaderboard.rate_events FOR ALL TO %I USING (true) WITH CHECK (true)', owner_role);
END $$;

-- ---------------------------------------------------------------- read: top N (+ the caller's own entry)
CREATE FUNCTION public.mmc_leaderboard_top(p_limit integer DEFAULT 10, p_entry uuid DEFAULT NULL)
RETURNS TABLE (rank bigint, display_name text, score integer, correct_count integer, items_completed integer, is_you boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH ranked AS (
    SELECT e.id, e.display_name, e.score, e.correct_count, e.items_completed,
           row_number() OVER (ORDER BY e.score DESC, e.correct_count DESC, e.items_completed DESC, e.created_at ASC, e.id ASC) AS rank
    FROM mmc_leaderboard.entries e
  )
  SELECT r.rank, r.display_name, r.score, r.correct_count, r.items_completed, (p_entry IS NOT NULL AND r.id = p_entry) AS is_you
  FROM ranked r
  WHERE r.rank <= LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50) OR (p_entry IS NOT NULL AND r.id = p_entry)
  ORDER BY r.rank;
$$;
COMMENT ON FUNCTION public.mmc_leaderboard_top(integer, uuid) IS 'Public read: rank, display name, score, correct, items. p_entry (an entry id returned to its submitter) marks/appends that row.';

-- ---------------------------------------------------------------- write: validated, rate-limited, idempotent
CREATE FUNCTION public.mmc_leaderboard_submit(
  p_display_name text, p_score integer, p_correct integer, p_wrong integer, p_items integer, p_duration integer,
  p_submission_key_hash text, p_client_hash text)
RETURNS TABLE (entry_id uuid, rank bigint, duplicate boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid; v_dup boolean := false;
BEGIN
  -- idempotency first: the same round re-sent (retry, refresh, flaky network) returns the original row
  SELECT e.id INTO v_id FROM mmc_leaderboard.entries e WHERE e.submission_key_hash = p_submission_key_hash;
  IF v_id IS NOT NULL THEN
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
    VALUES (p_display_name, p_score, p_correct, p_wrong, p_items, p_duration, p_submission_key_hash, p_client_hash)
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
COMMENT ON FUNCTION public.mmc_leaderboard_submit(text, integer, integer, integer, integer, integer, text, text) IS 'Server-only write (service_role, via the mmc-leaderboard-submit Edge Function). Idempotent on submission_key_hash; rate-limited per hashed client.';

-- Functions are executable by PUBLIC by default, and Supabase's default privileges grant new public functions to
-- anon/authenticated/service_role: reset everything, then grant exactly what is intended.
REVOKE ALL ON FUNCTION public.mmc_leaderboard_top(integer, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mmc_leaderboard_submit(text, integer, integer, integer, integer, integer, text, text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.mmc_leaderboard_submit(text, integer, integer, integer, integer, integer, text, text) FROM anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_top(integer, uuid) TO anon, authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_top(integer, uuid) TO service_role';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.mmc_leaderboard_submit(text, integer, integer, integer, integer, integer, text, text) TO service_role';
  END IF;
END $$;

COMMIT;
