-- AHMED AI MAX V10: task-aware provider telemetry for adaptive routing.
-- Additive and idempotent: keeps the historical provider_events table untouched.
CREATE TABLE IF NOT EXISTS provider_task_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'general',
  success INTEGER NOT NULL CHECK (success IN (0,1)),
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_task_events_type_created
  ON provider_task_events(task_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_provider_task_events_provider_created
  ON provider_task_events(provider, created_at DESC);
