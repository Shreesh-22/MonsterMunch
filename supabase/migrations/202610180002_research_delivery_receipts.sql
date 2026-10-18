-- LOCAL REVIEW ONLY: apply only after migration-history reconciliation is independently reviewed.
-- Operational delivery metadata; no new student measurements or browser privileges.
BEGIN;
ALTER TABLE mmc_research.research_sessions
 ADD COLUMN delivery_key_hash text CHECK (delivery_key_hash IS NULL OR delivery_key_hash ~ '^[0-9a-f]{64}$'),
 ADD COLUMN payload_hash text CHECK (payload_hash IS NULL OR payload_hash ~ '^[0-9a-f]{64}$'),
 ADD CONSTRAINT delivery_hash_pair CHECK ((delivery_key_hash IS NULL) = (payload_hash IS NULL));
CREATE UNIQUE INDEX research_sessions_delivery_key_idx ON mmc_research.research_sessions(delivery_key_hash) WHERE delivery_key_hash IS NOT NULL;
COMMENT ON COLUMN mmc_research.research_sessions.delivery_key_hash IS 'SHA-256 delivery idempotency key; not authentication. Immutable finalized uploads only.';
COMMENT ON COLUMN mmc_research.research_sessions.payload_hash IS 'SHA-256 canonical finalized bundle; reject conflicting retries. No UPDATE grant added.';
COMMIT;
