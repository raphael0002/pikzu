import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paymentName, timeLeft, trackerLabels, trackerStep } from '../src/lib/order-states.ts';

test('tracker steps follow the order states', () => {
  assert.equal(trackerStep('CREATED', 'esewa'), -1);
  assert.equal(trackerStep('CREATED', 'cod'), 0);
  assert.equal(trackerStep('READY_FOR_PICKUP'), 1);
  assert.equal(trackerStep('IN_TRANSIT'), 2);
  assert.equal(trackerStep('DELIVERED'), 3);
  assert.equal(trackerStep('RELEASED'), 4);
  assert.equal(trackerStep('CANCELLED'), -1);
  assert.equal(trackerLabels('cod')[0], 'Confirmed');
});

test('names and countdowns', () => {
  assert.equal(paymentName('esewa'), 'eSewa');
  const now = Date.parse('2026-11-19T00:00:00Z');
  assert.equal(timeLeft('2026-11-19T13:05:00Z', now), '13h 05m');
  assert.equal(timeLeft('2026-11-18T13:05:00Z', now), null);
});
