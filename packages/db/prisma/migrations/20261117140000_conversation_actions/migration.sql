-- Chat actions per side: archive, mute, delete for me.
ALTER TABLE "conversations" ADD COLUMN "buyer_archived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "seller_archived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "buyer_muted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "seller_muted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "buyer_cleared_at" TIMESTAMPTZ,
ADD COLUMN "seller_cleared_at" TIMESTAMPTZ;
