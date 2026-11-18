-- Views = plays (like TikTok/Reels/Shorts); viewers = distinct people (reach).
ALTER TABLE "listings" ADD COLUMN "unique_viewers" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "listing_viewers" (
    "listing_id" UUID NOT NULL,
    "viewer_key" TEXT NOT NULL,
    "first_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "listing_viewers_pkey" PRIMARY KEY ("listing_id", "viewer_key")
);
-- Until now each count was one per viewer per day: the closest estimate of reach so far.
UPDATE "listings" SET "unique_viewers" = "view_count";
