/*
  Warnings:

  - Added the required column `proof_code` to the `media_assets` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "outbox_published_at_id_idx";

-- AlterTable
ALTER TABLE "media_assets" ADD COLUMN     "proof_code" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "outbox" ADD COLUMN     "available_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "outbox_published_at_available_at_idx" ON "outbox"("published_at", "available_at");
