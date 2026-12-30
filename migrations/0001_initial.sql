-- AHMED AI MAX SaaS foundation (Cloudflare D1 / SQLite)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 100000,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('free','pro','ultra')),
  status TEXT NOT NULL CHECK (status IN ('active','expired','canceled','past_due')),
  current_period_end INTEGER NOT NULL,
  provider TEXT NOT NULL DEFAULT 'manual',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_daily_usage_day ON daily_usage(day);

CREATE TABLE IF NOT EXISTS user_data (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS provider_health (
  provider TEXT PRIMARY KEY,
  disabled_until INTEGER NOT NULL DEFAULT 0,
  last_status INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  success INTEGER NOT NULL CHECK (success IN (0,1)),
  status_code INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_events_created ON provider_events(created_at);
CREATE INDEX IF NOT EXISTS idx_provider_events_provider ON provider_events(provider, created_at);

CREATE TABLE IF NOT EXISTS billing_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('pro','ultra')),
  amount_dzd INTEGER NOT NULL,
  checkout_id TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('creating','pending','paid','failed','canceled')),
  created_at INTEGER NOT NULL,
  paid_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_billing_orders_user ON billing_orders(user_id, created_at);
CREATE TABLE IF NOT EXISTS billing_events (
  event_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES billing_orders(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

-- Password reset and verified-email flows intentionally require a configured mail provider.

CREATE TABLE IF NOT EXISTS auth_throttle (
  throttle_key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);

-- Activate/extend a 30-day plan only on the one-way pending -> paid transition.
CREATE TRIGGER IF NOT EXISTS activate_subscription_after_paid_order
AFTER UPDATE OF status ON billing_orders
WHEN OLD.status <> 'paid' AND NEW.status = 'paid'
BEGIN
  INSERT INTO subscriptions (user_id, plan, status, current_period_end, provider, updated_at)
  VALUES (
    NEW.user_id,
    NEW.plan,
    'active',
    MAX(CAST(strftime('%s','now') AS INTEGER) * 1000,
        COALESCE((SELECT current_period_end FROM subscriptions WHERE user_id = NEW.user_id), 0)) + 2592000000,
    'chargily',
    CAST(strftime('%s','now') AS INTEGER) * 1000
  )
  ON CONFLICT(user_id) DO UPDATE SET
    plan = excluded.plan,
    status = 'active',
    current_period_end = excluded.current_period_end,
    provider = 'chargily',
    updated_at = excluded.updated_at;
END;
