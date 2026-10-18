-- Preserve existing entries while accepting actual three-minute rounds.
BEGIN;
ALTER TABLE mmc_leaderboard.entries DROP CONSTRAINT entries_duration_range;
ALTER TABLE mmc_leaderboard.entries ADD CONSTRAINT entries_duration_range
  CHECK (duration_seconds BETWEEN 1 AND 180);
COMMIT;
