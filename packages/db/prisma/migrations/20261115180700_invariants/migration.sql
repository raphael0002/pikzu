-- Hand-written invariants Prisma cannot express. Functions, triggers, CHECK constraints
-- and sequences are invisible to Prisma's diff, so they don't cause drift.

-- ---------------------------------------------------------------------------
-- Money sanity
-- ---------------------------------------------------------------------------
ALTER TABLE "listings"
  ADD CONSTRAINT "listings_price_range" CHECK ("price_paisa" > 0 AND "price_paisa" <= 1000000000);

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_amounts_non_negative" CHECK (
    "item_paisa" > 0 AND "protection_fee_paisa" >= 0 AND "delivery_fee_paisa" >= 0
  ),
  ADD CONSTRAINT "orders_total_is_sum" CHECK (
    "total_paisa" = "item_paisa" + "protection_fee_paisa" + "delivery_fee_paisa"
  ),
  ADD CONSTRAINT "orders_state_version_non_negative" CHECK ("state_version" >= 0);

ALTER TABLE "order_items" ADD CONSTRAINT "order_items_price_positive" CHECK ("price_paisa" > 0);
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_amount_positive" CHECK ("amount_paisa" > 0);
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_positive" CHECK ("amount_paisa" > 0);
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_amount_positive" CHECK ("amount_paisa" > 0);
ALTER TABLE "offers" ADD CONSTRAINT "offers_amount_positive" CHECK ("amount_paisa" > 0);
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_amount_nonzero" CHECK ("amount" <> 0);
ALTER TABLE "consignors"
  ADD CONSTRAINT "consignors_share_range" CHECK ("default_share_bps" BETWEEN 0 AND 10000);
ALTER TABLE "listings"
  ADD CONSTRAINT "listings_consignor_share_range"
  CHECK ("consignor_share_bps" IS NULL OR "consignor_share_bps" BETWEEN 0 AND 10000);

-- ---------------------------------------------------------------------------
-- Double-entry ledger: every transaction has >= 2 entries summing to zero.
-- Checked at COMMIT (deferred) so entries can be inserted one by one.
-- ---------------------------------------------------------------------------
CREATE FUNCTION ledger_assert_balanced(tx_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  total numeric;
  n int;
BEGIN
  SELECT COALESCE(SUM(amount), 0), COUNT(*) INTO total, n FROM ledger_entries WHERE transaction_id = tx_id;
  IF total <> 0 OR n < 2 THEN
    RAISE EXCEPTION 'ledger transaction % is unbalanced (sum=%, entries=%)', tx_id, total, n
      USING ERRCODE = '23514';
  END IF;
END $$;

CREATE FUNCTION ledger_entries_balanced_trg() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ledger_assert_balanced(NEW.transaction_id);
  RETURN NULL;
END $$;

CREATE FUNCTION ledger_transactions_balanced_trg() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ledger_assert_balanced(NEW.id);
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER "ledger_entries_balanced"
  AFTER INSERT ON "ledger_entries" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_entries_balanced_trg();

CREATE CONSTRAINT TRIGGER "ledger_transactions_balanced"
  AFTER INSERT ON "ledger_transactions" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_transactions_balanced_trg();

-- ---------------------------------------------------------------------------
-- Append-only audit tables (5-year retention; corrections are new rows).
-- TRUNCATE is still allowed for test resets.
-- ---------------------------------------------------------------------------
CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;

CREATE TRIGGER "ledger_entries_append_only" BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "ledger_transactions_append_only" BEFORE UPDATE OR DELETE ON "ledger_transactions"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "order_events_append_only" BEFORE UPDATE OR DELETE ON "order_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "audit_log_append_only" BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER "invoices_append_only" BEFORE UPDATE OR DELETE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------------------
-- Listing full-text vector ('simple' config: mixed Nepali/English text).
-- ---------------------------------------------------------------------------
CREATE FUNCTION listings_search_vector_trg() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('simple', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(NEW.description, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(NEW.specs::text, '')), 'C');
  RETURN NEW;
END $$;

CREATE TRIGGER "listings_search_vector"
  BEFORE INSERT OR UPDATE OF "title", "description", "specs" ON "listings"
  FOR EACH ROW EXECUTE FUNCTION listings_search_vector_trg();

-- ---------------------------------------------------------------------------
-- Human-readable numbers. Invoices need a strictly increasing series.
-- ---------------------------------------------------------------------------
CREATE SEQUENCE "order_number_seq" START 100001;
CREATE SEQUENCE "invoice_number_seq" START 1;
