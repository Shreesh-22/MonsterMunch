-- LOCAL DESIGN ONLY. No JWT/browser role is a member of these NOLOGIN groups.
-- Future trusted server verifies consent + capability, then sets authorized_session_id in its DB transaction.
-- A supplied session ID alone is NEVER authorization. Roles and schema collisions require review before applying.
BEGIN;
CREATE ROLE mmc_research_reader NOLOGIN NOBYPASSRLS;
CREATE ROLE mmc_identity_reader NOLOGIN NOBYPASSRLS;
CREATE ROLE mmc_research_ingest NOLOGIN NOBYPASSRLS;
GRANT USAGE ON SCHEMA mmc_research TO mmc_research_reader, mmc_research_ingest;
GRANT USAGE ON SCHEMA mmc_identity TO mmc_identity_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA mmc_research TO mmc_research_reader;
GRANT SELECT ON mmc_identity.session_identity TO mmc_identity_reader;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA mmc_research TO mmc_research_ingest;
GRANT UPDATE (checkpoint,status,last_saved_at,completed_at,active_ms,screen_active_ms,field_status) ON mmc_research.research_sessions TO mmc_research_ingest;
CREATE POLICY researcher_read ON mmc_research.research_sessions FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.research_sessions FOR SELECT TO mmc_research_ingest USING (id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.research_sessions FOR INSERT TO mmc_research_ingest WITH CHECK (id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.activity_events FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.activity_events FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.activity_events FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.training_plans FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.training_plans FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.training_plans FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.training_responses FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.training_responses FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.training_responses FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.knn_models FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.knn_models FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.knn_models FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.encounters FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.encounters FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.encounters FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.prediction_explanations FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.prediction_explanations FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.prediction_explanations FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.prediction_neighbors FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.prediction_neighbors FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.prediction_neighbors FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.session_results FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.session_results FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.session_results FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.feedback_records FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.feedback_records FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.feedback_records FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY researcher_read ON mmc_research.retraining_events FOR SELECT TO mmc_research_reader USING (true);
CREATE POLICY ingest_read_scoped ON mmc_research.retraining_events FOR SELECT TO mmc_research_ingest USING (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_insert_scoped ON mmc_research.retraining_events FOR INSERT TO mmc_research_ingest WITH CHECK (session_id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY ingest_update_session ON mmc_research.research_sessions FOR UPDATE TO mmc_research_ingest USING (id = nullif(current_setting('mmc.authorized_session_id', true), '')) WITH CHECK (id = nullif(current_setting('mmc.authorized_session_id', true), ''));
CREATE POLICY authorized_identity_read ON mmc_identity.session_identity FOR SELECT TO mmc_identity_reader USING (true);
-- Child records are immutable: future ingestion must submit finalized rows, not partial encounter upserts.
-- Updating child lifecycles requires a separately reviewed revision protocol and policies.
-- Identity ingestion deliberately has no grant or policy until separate identity authorization is approved.
-- No DELETE grants or policies. No anon/authenticated grants, policies or role membership.
COMMIT;
