-- Public promo codes are shown on items as offers.
ALTER TABLE "promo_codes" ADD COLUMN "public" BOOLEAN NOT NULL DEFAULT false;
