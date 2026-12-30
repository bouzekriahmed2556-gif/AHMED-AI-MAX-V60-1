-- V36: query-performance indexes only; no destructive schema changes.
CREATE INDEX IF NOT EXISTS idx_company_tasks_user_due ON company_tasks(user_id, due_date, status);
CREATE INDEX IF NOT EXISTS idx_company_tasks_user_priority ON company_tasks(user_id, priority, updated_at DESC);
