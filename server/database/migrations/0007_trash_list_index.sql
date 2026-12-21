-- Shared trash is queried and pruned per list (most recent first).
CREATE INDEX IF NOT EXISTS idx_deleted_list_time ON deleted_items(list_id, deleted_at DESC);
