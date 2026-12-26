-- Optional opaque token enabling unauthenticated read-only access at /p/:token.
-- NULL means the list is private.
ALTER TABLE lists ADD COLUMN public_token TEXT;
CREATE UNIQUE INDEX idx_lists_public_token ON lists(public_token) WHERE public_token IS NOT NULL;
