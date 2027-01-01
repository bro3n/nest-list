-- Soft-archive flag and timestamp on a list itself (owner-controlled).
-- 0 = active list (shown on home), 1 = archived list (shown in archived lists).
ALTER TABLE lists ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lists ADD COLUMN archived_at TEXT;
