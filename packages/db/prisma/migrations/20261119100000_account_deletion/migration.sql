-- Account deletion with a 30-day grace period.
ALTER TABLE "users" ADD COLUMN "deletion_requested_at" TIMESTAMPTZ, ADD COLUMN "deleted_at" TIMESTAMPTZ;
CREATE INDEX "users_deletion_requested_at_idx" ON "users"("deletion_requested_at") WHERE "deletion_requested_at" IS NOT NULL;
