-- Orders: the total is item + protection + delivery minus any platform-funded promo.
ALTER TABLE "orders" DROP CONSTRAINT "orders_total_is_sum";
ALTER TABLE "orders" ADD CONSTRAINT "orders_total_is_sum"
  CHECK (total_paisa = item_paisa + protection_fee_paisa + delivery_fee_paisa - platform_discount_paisa);
ALTER TABLE "orders" ADD CONSTRAINT "orders_platform_discount_valid"
  CHECK (platform_discount_paisa >= 0 AND platform_discount_paisa <= item_paisa);
