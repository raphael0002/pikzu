-- Shop search by username and name (contains and typo-tolerant).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS sellers_handle_trgm_idx ON sellers USING gin (handle gin_trgm_ops);
CREATE INDEX IF NOT EXISTS sellers_display_name_trgm_idx ON sellers USING gin (lower(display_name) gin_trgm_ops);
