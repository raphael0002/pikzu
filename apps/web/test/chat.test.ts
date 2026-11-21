import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptedAmount, itemLinks, sameBurst, tickFor, type ChatMessage } from '../src/lib/chat.ts';

const msg = (over: Partial<ChatMessage>): ChatMessage => ({
  id: 'm',
  senderUserId: 'a',
  kind: 'text',
  body: '',
  wasMasked: false,
  offerId: null,
  createdAt: '2026-11-19T10:00:00.000Z',
  ...over,
});

test('ticks: pending, read, delivered, sent', () => {
  assert.equal(tickFor(msg({ pending: 'failed' }), null, null), 'failed');
  assert.equal(tickFor(msg({}), '2026-11-19T10:00:01Z', null), 'read');
  assert.equal(tickFor(msg({}), null, '2026-11-19T10:00:00.000Z'), 'delivered');
  assert.equal(tickFor(msg({}), '2026-11-19T09:00:00Z', null), 'sent');
});

test('bursts within 5 minutes from the same sender', () => {
  const a = msg({});
  assert.equal(sameBurst(a, msg({ createdAt: '2026-11-19T10:04:59.000Z' })), true);
  assert.equal(sameBurst(a, msg({ createdAt: '2026-11-19T10:05:01.000Z' })), false);
  assert.equal(sameBurst(a, msg({ senderUserId: 'b' })), false);
});

test('finds item links and accepted amounts', () => {
  assert.deepEqual(itemLinks('look https://pikzu.com/@ktm_thrift/blue-jacket-a1b2 ok'), [
    { handle: 'ktm_thrift', slug: 'blue-jacket-a1b2' },
  ]);
  assert.equal(acceptedAmount('Accepted Rs 1,200. Check out within 24 hours.'), 'Rs 1,200');
  assert.equal(acceptedAmount('Declined'), null);
});
