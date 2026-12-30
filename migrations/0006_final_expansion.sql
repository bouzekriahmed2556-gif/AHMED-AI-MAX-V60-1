-- V21 FINAL EXPANSION — additive-only security, execution and backup metadata.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_expiry ON password_reset_tokens(expires_at);

-- Never persist customer code or program output in telemetry.
CREATE TABLE IF NOT EXISTS code_execution_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  language TEXT NOT NULL DEFAULT 'python',
  success INTEGER NOT NULL CHECK (success IN (0,1)),
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_code_execution_user_created ON code_execution_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS backup_runs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running','success','failed')),
  object_key TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  error_code TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_backup_runs_started ON backup_runs(started_at DESC);

INSERT OR IGNORE INTO owner_feature_flags (feature_key, enabled, updated_at)
VALUES ('max_code_execution', 1, CAST(strftime('%s','now') AS INTEGER) * 1000),
       ('max_mission', 1, CAST(strftime('%s','now') AS INTEGER) * 1000),
       ('max_web_search', 1, CAST(strftime('%s','now') AS INTEGER) * 1000);

CREATE TABLE IF NOT EXISTS backup_lock (
  lock_id TEXT PRIMARY KEY CHECK (lock_id = 'primary'),
  locked_until INTEGER NOT NULL DEFAULT 0,
  locked_by TEXT NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO backup_lock (lock_id, locked_until, locked_by) VALUES ('primary', 0, '');
