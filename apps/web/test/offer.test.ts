import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offerProblem, offerRange, offerSuggestions } from '../src/lib/offer.ts';

test('range is 30% floor to asking minus Rs 1', () => {
  assert.deepEqual(offerRange(200_000), [60_000, 199_900]);
  assert.deepEqual(offerRange(100_001), [30_001, 99_901]);
});

test('problems match the app copy', () => {
  assert.equal(offerProblem(null, 200_000), 'Enter an amount');
  assert.equal(offerProblem(200_000, 200_000), "That's full price — just buy it");
  assert.match(offerProblem(50_000, 200_000)!, /^Offer at least Rs/);
  assert.equal(offerProblem(150_000, 200_000), null);
});

test('chips are 10/15/20% off rounded to Rs 10', () => {
  assert.deepEqual(offerSuggestions(128_500), [
    { pct: 10, paisa: 116_000 },
    { pct: 15, paisa: 109_000 },
    { pct: 20, paisa: 103_000 },
  ]);
});
