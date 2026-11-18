-- CreateTable
CREATE TABLE "listing_hashtags" (
    "listing_id" UUID NOT NULL,
    "tag" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listing_hashtags_pkey" PRIMARY KEY ("listing_id","tag")
);

-- CreateIndex
CREATE INDEX "listing_hashtags_tag_created_at_idx" ON "listing_hashtags"("tag", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "listing_hashtags" ADD CONSTRAINT "listing_hashtags_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

