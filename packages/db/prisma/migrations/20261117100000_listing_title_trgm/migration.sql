-- Trigram retrieval for search (typos, partial words) and the degraded mode without Meilisearch.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS listings_title_trgm_idx ON listings USING gin (title gin_trgm_ops);
