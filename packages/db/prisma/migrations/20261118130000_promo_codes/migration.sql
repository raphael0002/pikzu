-- Promo codes become their own entity (seller or platform funded, % or amount, limits).
CREATE TABLE "promo_codes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "seller_id" UUID,
    "listing_id" UUID,
    "kind" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "max_discount_paisa" INTEGER,
    "min_order_paisa" INTEGER NOT NULL DEFAULT 0,
    "first_order_only" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMPTZ,
    "ends_at" TIMESTAMPTZ,
    "max_uses" INTEGER,
    "per_user_limit" INTEGER NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_codes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_codes_kind_check" CHECK (kind IN ('percent', 'amount')),
    CONSTRAINT "promo_codes_value_check" CHECK ((kind = 'percent' AND value BETWEEN 1 AND 90) OR (kind = 'amount' AND value >= 100))
);
CREATE UNIQUE INDEX "promo_codes_code_key" ON "promo_codes"("code");
CREATE INDEX "promo_codes_seller_id_idx" ON "promo_codes"("seller_id");

CREATE TABLE "promo_redemptions" (
    "id" UUID NOT NULL,
    "promo_code_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "discount_paisa" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_redemptions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "promo_redemptions_order_id_key" ON "promo_redemptions"("order_id");
CREATE INDEX "promo_redemptions_promo_code_id_user_id_idx" ON "promo_redemptions"("promo_code_id", "user_id");

-- Move existing listing codes over (seller-funded, that listing only, unlimited uses).
INSERT INTO "promo_codes" ("id", "code", "seller_id", "listing_id", "kind", "value", "per_user_limit")
SELECT gen_random_uuid(), l.promo_code, l.seller_id, l.id, 'percent', l.promo_percent, 1000
FROM "listings" l WHERE l.promo_code IS NOT NULL AND l.promo_percent IS NOT NULL
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "listings" DROP CONSTRAINT IF EXISTS "listings_promo_check";
ALTER TABLE "listings" DROP COLUMN "promo_code", DROP COLUMN "promo_percent";

ALTER TABLE "orders" ADD COLUMN "platform_discount_paisa" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "promo_code_id" UUID;
