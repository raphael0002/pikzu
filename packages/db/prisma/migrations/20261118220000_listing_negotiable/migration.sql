-- Offers only on listings the seller marked negotiable.
ALTER TABLE "listings" ADD COLUMN "negotiable" BOOLEAN NOT NULL DEFAULT false;
