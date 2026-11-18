-- Text search uses a 384-d sentence model (all-MiniLM-L6-v2); photos keep CLIP 512-d.
DROP INDEX IF EXISTS "listings_text_embedding_idx";
ALTER TABLE "listings" DROP COLUMN "text_embedding";
ALTER TABLE "listings" ADD COLUMN "text_embedding" vector(384);
CREATE INDEX "listings_text_embedding_idx" ON "listings" USING hnsw ("text_embedding" vector_cosine_ops);
