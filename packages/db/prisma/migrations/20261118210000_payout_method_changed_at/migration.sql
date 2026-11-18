-- Payouts wait 24 h after the destination changes.
ALTER TABLE "sellers" ADD COLUMN "payout_method_changed_at" TIMESTAMPTZ;
