-- V35 Company Studio: private per-user execution board.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS company_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  due_date TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_company_tasks_user_updated ON company_tasks(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_company_tasks_user_status ON company_tasks(user_id, status, due_date);
