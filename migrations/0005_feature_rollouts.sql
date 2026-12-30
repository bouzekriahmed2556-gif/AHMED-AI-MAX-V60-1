-- AHMED AI MAX V20 MAX RELEASE GUARD
-- Additive rollout controls; does not modify users or existing feature flags.
CREATE TABLE IF NOT EXISTS owner_feature_rollouts (
  feature_key TEXT PRIMARY KEY,
  rollout_percent INTEGER NOT NULL DEFAULT 100 CHECK (rollout_percent BETWEEN 0 AND 100),
  beta_user_ids_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);
