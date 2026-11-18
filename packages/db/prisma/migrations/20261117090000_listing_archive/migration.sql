-- AlterTable
ALTER TABLE "listings" ADD COLUMN     "archived_at" TIMESTAMPTZ,
ADD COLUMN     "status_before_archive" "ListingStatus";

