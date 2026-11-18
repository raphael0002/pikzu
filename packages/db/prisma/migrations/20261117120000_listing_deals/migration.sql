-- Deals: sale price (optionally time-boxed) and a promo code for a percentage off.
ALTER TABLE "listings" ADD COLUMN "sale_price_paisa" INTEGER,
ADD COLUMN "sale_ends_at" TIMESTAMPTZ,
ADD COLUMN "promo_code" TEXT,
ADD COLUMN "promo_percent" INTEGER;

ALTER TABLE "listings" ADD CONSTRAINT "listings_sale_price_check"
  CHECK (sale_price_paisa IS NULL OR (sale_price_paisa >= 100 AND sale_price_paisa < price_paisa));
ALTER TABLE "listings" ADD CONSTRAINT "listings_promo_check"
  CHECK ((promo_code IS NULL AND promo_percent IS NULL) OR (promo_code IS NOT NULL AND promo_percent BETWEEN 1 AND 90));
