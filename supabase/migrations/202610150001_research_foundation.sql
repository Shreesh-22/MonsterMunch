-- Observed optional values: preserve status/reason in field_status using source camelCase keys.
-- Session field_status also retains envelope identity/trainingPlan/knn/results states, never identity values.
-- LOCAL DESIGN ONLY. Do not apply until project metadata, authorization and research approval are reviewed.
BEGIN;
CREATE SCHEMA mmc_research;
CREATE SCHEMA mmc_identity;
REVOKE ALL ON SCHEMA mmc_research, mmc_identity FROM PUBLIC, anon, authenticated;

CREATE TABLE mmc_research.research_sessions (
 field_status jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_status) = 'object'),
 id text PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 1024),
 schema_version integer NOT NULL CHECK (schema_version = 1),
 checkpoint text NOT NULL,
 status text NOT NULL CHECK (status IN ('incomplete','completed')),
 started_at timestamptz,
 started_at_status text NOT NULL CHECK (started_at_status IN ('recorded','not_collected','not_applicable')),
 first_observed_at timestamptz,
 last_saved_at timestamptz NOT NULL,
 completed_at timestamptz,
 active_ms double precision CHECK (active_ms >= 0 AND active_ms < 'Infinity'::float8),
 screen_active_ms jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(screen_active_ms) = 'object'),
 activity_coverage text NOT NULL DEFAULT 'prospective-only' CHECK (activity_coverage = 'prospective-only'),
 received_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((started_at_status = 'recorded') = (started_at IS NOT NULL))
);
CREATE TABLE mmc_identity.session_identity (
 session_id text PRIMARY KEY REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 nickname text CHECK (length(nickname) <= 32),
 nickname_status text NOT NULL CHECK (nickname_status IN ('recorded','not_collected','not_applicable')),
 status_reason text,
 CHECK ((nickname_status = 'recorded') = (nickname IS NOT NULL))
);
CREATE TABLE mmc_research.activity_events (
 field_status jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_status) = 'object'),
 id text PRIMARY KEY,
 session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 event_type text NOT NULL CHECK (event_type IN ('session_started','session_resumed','session_paused','session_completed','screen_entered','screen_exited','ui_action','training_started','training_item_presented','training_label_submitted','training_completed','gameplay_started','item_encountered','item_inspected','prediction_generated','monster_action_completed','results_viewed','session_exported','feedback_submitted','label_corrected','training_example_added','training_example_removed','feature_selection_changed','retraining_started','retraining_completed')),
 occurred_at timestamptz NOT NULL, screen text NOT NULL, item_id text,
 metadata jsonb NOT NULL CHECK (jsonb_typeof(metadata) = 'object'), dedupe_key text,
 UNIQUE (session_id, dedupe_key), UNIQUE (id, session_id)
);
CREATE TABLE mmc_research.training_plans (
 field_status jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_status) = 'object'),
 session_id text PRIMARY KEY REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 item_order jsonb NOT NULL CHECK (jsonb_typeof(item_order) = 'array'),
 selection_strategy text NOT NULL, started_at timestamptz NOT NULL, completed_at timestamptz,
 completed boolean NOT NULL DEFAULT false
);
CREATE TABLE mmc_research.training_responses (
 field_status jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_status) = 'object'),
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 item_id text NOT NULL, presentation_order integer NOT NULL CHECK (presentation_order >= 0),
 features_displayed jsonb NOT NULL CHECK (jsonb_typeof(features_displayed) = 'object'),
 student_label text NOT NULL CHECK (student_label IN ('food','non-food')),
 presented_at timestamptz NOT NULL, responded_at timestamptz NOT NULL,
 response_seconds double precision NOT NULL CHECK (response_seconds >= 0 AND response_seconds < 'Infinity'::float8),
 response_time_basis text NOT NULL CHECK (response_time_basis IN ('foreground-active','legacy-wall')),
 feature_priorities jsonb, feature_priorities_status text NOT NULL CHECK (feature_priorities_status IN ('recorded','not_collected','not_applicable')),
 CHECK ((feature_priorities_status = 'recorded') = (feature_priorities IS NOT NULL)),
 UNIQUE (session_id, presentation_order), UNIQUE (id, session_id)
);
CREATE TABLE mmc_research.knn_models (
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 k integer NOT NULL CHECK (k > 0), feature_encoding_version text NOT NULL,
 encoder jsonb NOT NULL CHECK (jsonb_typeof(encoder) = 'object'),
 training_examples jsonb NOT NULL CHECK (jsonb_typeof(training_examples) = 'array'),
 training_vectors jsonb NOT NULL CHECK (jsonb_typeof(training_vectors) = 'array'),
 UNIQUE (id, session_id)
);
CREATE TABLE mmc_research.encounters (
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 item_id text NOT NULL, slot integer NOT NULL CHECK (slot >= 0),
 encountered_at timestamptz NOT NULL, noticed_at timestamptz, inspected_at timestamptz, resolved_at timestamptz,
 item_features jsonb,
 student_prediction text CHECK (student_prediction IN ('food','non-food')),
 student_prediction_status text NOT NULL CHECK (student_prediction_status IN ('recorded','not_collected','not_applicable')),
 munch_prediction text CHECK (munch_prediction IN ('food','non-food')),
 monster_action text CHECK (monster_action IN ('eat','leave')),
 ground_truth_label text CHECK (ground_truth_label IN ('food','not_food')), correct boolean,
 reaction_animation text, -- Schema v1 permits historical/custom animation identifiers.
 animation_completed boolean,
 completion_status text NOT NULL CHECK (completion_status IN ('spawned','noticed','inspected','decision_completed','completed','cancelled')),
 prediction_association text NOT NULL CHECK (prediction_association IN ('explicit-id','legacy-item-time','not_collected')),
 field_status jsonb NOT NULL CHECK (jsonb_typeof(field_status) = 'object'),
 CHECK ((student_prediction_status = 'recorded') = (student_prediction IS NOT NULL)),
 UNIQUE (session_id, item_id, slot, encountered_at), UNIQUE (id, session_id)
);
CREATE TABLE mmc_research.prediction_explanations (
 field_status jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_status) = 'object'),
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 encounter_id text, item_id text NOT NULL,
 k integer NOT NULL CHECK (k > 0), effective_k integer NOT NULL CHECK (effective_k > 0 AND effective_k <= k),
 feature_encoding_version text NOT NULL, item_features jsonb NOT NULL, numeric_features jsonb NOT NULL,
 feature_vector jsonb NOT NULL CHECK (jsonb_typeof(feature_vector) = 'array'),
 predicted_label text NOT NULL CHECK (predicted_label IN ('food','non-food')),
 food_votes integer NOT NULL CHECK (food_votes >= 0), non_food_votes integer NOT NULL CHECK (non_food_votes >= 0),
 tied boolean NOT NULL, explanation text NOT NULL,
 ground_truth_label text NOT NULL CHECK (ground_truth_label IN ('food','not_food')), correct boolean NOT NULL,
 animation_outcome text NOT NULL, animation_completed boolean NOT NULL, trained_item boolean NOT NULL,
 recorded_at timestamptz NOT NULL,
 CHECK (food_votes + non_food_votes = effective_k),
 UNIQUE (id, session_id),
 FOREIGN KEY (encounter_id, session_id) REFERENCES mmc_research.encounters(id, session_id) ON DELETE RESTRICT
);
CREATE TABLE mmc_research.prediction_neighbors (
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 explanation_id text NOT NULL, rank integer NOT NULL CHECK (rank > 0),
 training_item_id text NOT NULL, student_label text NOT NULL CHECK (student_label IN ('food','non-food')),
 distance double precision NOT NULL CHECK (distance >= 0 AND distance < 'Infinity'::float8),
 feature_vector jsonb NOT NULL CHECK (jsonb_typeof(feature_vector) = 'array'), training_order integer NOT NULL CHECK (training_order >= 0),
 FOREIGN KEY (explanation_id, session_id) REFERENCES mmc_research.prediction_explanations(id, session_id) ON DELETE RESTRICT,
 UNIQUE (explanation_id, rank), UNIQUE (explanation_id, training_item_id)
);
CREATE TABLE mmc_research.session_results (
 field_status jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_status) = 'object'),
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 training_examples integer NOT NULL CHECK (training_examples >= 0), items_encountered integer NOT NULL CHECK (items_encountered >= 0),
 total_predictions integer NOT NULL CHECK (total_predictions >= 0), correct integer NOT NULL CHECK (correct >= 0), incorrect integer NOT NULL CHECK (incorrect >= 0),
 accuracy double precision NOT NULL CHECK (accuracy BETWEEN 0 AND 100), score integer NOT NULL CHECK (score >= 0),
 confused_item_ids jsonb NOT NULL CHECK (jsonb_typeof(confused_item_ids) = 'array'), completed_at timestamptz,
 CHECK (total_predictions = correct + incorrect),
 CHECK (abs(accuracy - CASE WHEN total_predictions = 0 THEN 0 ELSE 100.0 * correct / total_predictions END) < 0.000000001),
 UNIQUE (id, session_id)
);
CREATE TABLE mmc_research.feedback_records (
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 occurred_at timestamptz NOT NULL, item_id text, feedback_kind text NOT NULL CHECK (feedback_kind IN ('feedback_submitted','label_corrected','training_example_added','training_example_removed','feature_selection_changed')),
 rating text CHECK (rating IN ('up','down')), corrected_label text CHECK (corrected_label IN ('food','non-food')),
 changed_examples jsonb, changed_features jsonb,
 results_before_id text, results_after_id text,
 field_status jsonb NOT NULL CHECK (jsonb_typeof(field_status) = 'object'),
 FOREIGN KEY (results_before_id, session_id) REFERENCES mmc_research.session_results(id, session_id) ON DELETE RESTRICT,
 FOREIGN KEY (results_after_id, session_id) REFERENCES mmc_research.session_results(id, session_id) ON DELETE RESTRICT,
 UNIQUE (id, session_id)
);
CREATE TABLE mmc_research.retraining_events (
 id text PRIMARY KEY, session_id text NOT NULL REFERENCES mmc_research.research_sessions(id) ON DELETE RESTRICT,
 started_at timestamptz NOT NULL, completed_at timestamptz,
 results_before_id text, results_after_id text, model_before jsonb, model_after jsonb, results_before jsonb, results_after jsonb,
 field_status jsonb NOT NULL CHECK (jsonb_typeof(field_status) = 'object'),
 FOREIGN KEY (results_before_id, session_id) REFERENCES mmc_research.session_results(id, session_id) ON DELETE RESTRICT,
 FOREIGN KEY (results_after_id, session_id) REFERENCES mmc_research.session_results(id, session_id) ON DELETE RESTRICT,
 UNIQUE (id, session_id)
);
ALTER TABLE mmc_research.research_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.research_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.activity_events FORCE ROW LEVEL SECURITY;
CREATE INDEX activity_events_session_idx ON mmc_research.activity_events(session_id);
ALTER TABLE mmc_research.training_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.training_plans FORCE ROW LEVEL SECURITY;
CREATE INDEX training_plans_session_idx ON mmc_research.training_plans(session_id);
ALTER TABLE mmc_research.training_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.training_responses FORCE ROW LEVEL SECURITY;
CREATE INDEX training_responses_session_idx ON mmc_research.training_responses(session_id);
ALTER TABLE mmc_research.knn_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.knn_models FORCE ROW LEVEL SECURITY;
CREATE INDEX knn_models_session_idx ON mmc_research.knn_models(session_id);
ALTER TABLE mmc_research.encounters ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.encounters FORCE ROW LEVEL SECURITY;
CREATE INDEX encounters_session_idx ON mmc_research.encounters(session_id);
ALTER TABLE mmc_research.prediction_explanations ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.prediction_explanations FORCE ROW LEVEL SECURITY;
CREATE INDEX prediction_explanations_session_idx ON mmc_research.prediction_explanations(session_id);
ALTER TABLE mmc_research.prediction_neighbors ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.prediction_neighbors FORCE ROW LEVEL SECURITY;
CREATE INDEX prediction_neighbors_session_idx ON mmc_research.prediction_neighbors(session_id);
ALTER TABLE mmc_research.session_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.session_results FORCE ROW LEVEL SECURITY;
CREATE INDEX session_results_session_idx ON mmc_research.session_results(session_id);
ALTER TABLE mmc_research.feedback_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.feedback_records FORCE ROW LEVEL SECURITY;
CREATE INDEX feedback_records_session_idx ON mmc_research.feedback_records(session_id);
ALTER TABLE mmc_research.retraining_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_research.retraining_events FORCE ROW LEVEL SECURITY;
CREATE INDEX retraining_events_session_idx ON mmc_research.retraining_events(session_id);
ALTER TABLE mmc_identity.session_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE mmc_identity.session_identity FORCE ROW LEVEL SECURITY;
CREATE INDEX activity_events_session_time_idx ON mmc_research.activity_events(session_id, occurred_at);
CREATE INDEX encounters_session_item_idx ON mmc_research.encounters(session_id, item_id);
REVOKE ALL ON ALL TABLES IN SCHEMA mmc_research, mmc_identity FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA mmc_research REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA mmc_identity REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
COMMIT;
