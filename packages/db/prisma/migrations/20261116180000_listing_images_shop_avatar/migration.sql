-- AlterTable
ALTER TABLE "listings" ADD COLUMN     "images" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "sellers" ADD COLUMN     "avatar_url" TEXT;

