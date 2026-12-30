-- V59: additive relay tables for outbound Windows Local Agent polling.
-- This migration does not modify or delete existing application data.
CREATE TABLE IF NOT EXISTS local_agent_devices (
  device_id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  hostname TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT '',
  node_version TEXT NOT NULL DEFAULT '',
  inventory_json TEXT NOT NULL DEFAULT '{}',
  last_seen_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_local_agent_devices_owner_seen
  ON local_agent_devices(owner_user_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS local_agent_jobs (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  device_id TEXT,
  action TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  claimed_at INTEGER,
  finished_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_local_agent_jobs_owner_status_created
  ON local_agent_jobs(owner_user_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_local_agent_jobs_device_status
  ON local_agent_jobs(device_id, status, updated_at);

CREATE INDEX IF NOT EXISTS idx_local_agent_jobs_finished
  ON local_agent_jobs(owner_user_id, finished_at);
