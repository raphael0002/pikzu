-- Ads: paid boosts wait for admin review; sponsor banners.
ALTER TYPE "BoostStatus" ADD VALUE 'pending_review';
ALTER TYPE "BoostStatus" ADD VALUE 'rejected';

ALTER TABLE "boosts" ADD COLUMN "impressions" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "review_note" TEXT;

CREATE TABLE "banners" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "link_url" TEXT NOT NULL,
    "placement" TEXT NOT NULL DEFAULT 'explore',
    "sponsor" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "starts_at" TIMESTAMPTZ,
    "ends_at" TIMESTAMPTZ,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "banners_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "banners_placement_active_sort_idx" ON "banners"("placement", "active", "sort");
