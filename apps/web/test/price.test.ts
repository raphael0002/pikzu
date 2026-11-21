import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compactCount,
  compactNpr,
  countdown,
  percentOff,
  priceNow,
  saleEndsLabel,
} from '../src/lib/price.ts';

test('priceNow uses the sale price while a sale runs', () => {
  assert.equal(priceNow({ pricePaisa: 160_000, salePricePaisa: 128_000 }), 128_000);
  assert.equal(priceNow({ pricePaisa: 160_000, salePricePaisa: null }), 160_000);
});

test('percentOff matches the app (rounded) and ignores non-discounts', () => {
  assert.equal(percentOff({ pricePaisa: 160_000, salePricePaisa: 128_000 }), 20);
  assert.equal(percentOff({ pricePaisa: 100_000, salePricePaisa: 100_000 }), null);
  assert.equal(percentOff({ pricePaisa: 100_000 }), null);
});

test('compact formats use k and lakh', () => {
  assert.equal(compactNpr(95_000), 'Rs 950');
  assert.equal(compactNpr(120_000), 'Rs 1.2k');
  assert.equal(compactNpr(15_000_000), 'Rs 1.5L');
  assert.equal(compactCount(1200), '1.2k');
  assert.equal(compactCount(15_000), '15k');
});

test('countdown and sale labels', () => {
  assert.equal(countdown(5 * 3600_000 + 12 * 60_000), '5h 12m');
  assert.equal(countdown(2 * 86_400_000 + 4 * 3600_000), '2d 4h');
  assert.equal(countdown(0), 'Ended');
  const now = Date.parse('2026-11-19T00:00:00Z');
  assert.equal(saleEndsLabel('2026-11-19T05:30:00Z', now), 'Sale ends in 5 h');
  assert.equal(saleEndsLabel('2026-11-18T00:00:00Z', now), null);
});
