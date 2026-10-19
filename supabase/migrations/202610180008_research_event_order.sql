-- Preserve the recorder's actual array order, including events sharing one timestamp.
-- Historical records remain NULL; no retrospective order is fabricated.
BEGIN;
ALTER TABLE mmc_research.activity_events ADD COLUMN source_sequence integer CHECK (source_sequence>=0);
CREATE UNIQUE INDEX activity_events_source_sequence_idx ON mmc_research.activity_events(session_id,source_sequence) WHERE source_sequence IS NOT NULL;
COMMIT;
