-- Semantic and photo search (pgvector + CLIP), and search inside videos (speech + on-screen text).
CREATE EXTENSION IF NOT EXISTS "vector";
ALTER TABLE "listings" ADD COLUMN "text_embedding" vector(512),
ADD COLUMN "image_embedding" vector(512),
ADD COLUMN "transcript" TEXT,
ADD COLUMN "screen_text" TEXT;
CREATE INDEX "listings_text_embedding_idx" ON "listings" USING hnsw ("text_embedding" vector_cosine_ops);
CREATE INDEX "listings_image_embedding_idx" ON "listings" USING hnsw ("image_embedding" vector_cosine_ops);
