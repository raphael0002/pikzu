import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleFromName, normalizeTag, salePrice, unitFor, useSegments } from '../src/lib/sell.ts';

test('discounts: % 1–90 rounded to the rupee, Rs below the price', () => {
  assert.equal(salePrice(200_000, 'percent', 20), 160_000);
  assert.equal(salePrice(199_900, 'percent', 15), 169_900);
  assert.equal(salePrice(200_000, 'percent', 95), null);
  assert.equal(salePrice(200_000, 'rupees', 500), 150_000);
  assert.equal(salePrice(200_000, 'rupees', 2000), null);
  assert.equal(salePrice(200_000, 'none', 10), null);
});

test('tags, units, widgets and handles', () => {
  assert.equal(normalizeTag('#Street Wear!'), 'streetwear');
  assert.equal(normalizeTag('##धागो'), 'धागो');
  assert.equal(unitFor('chestCm'), 'cm');
  assert.equal(unitFor('storageGb'), 'GB');
  assert.equal(unitFor('brand'), null);
  assert.equal(useSegments(['EU', 'UK', 'US']), true);
  assert.equal(useSegments(['a', 'b', 'c', 'd', 'e']), false);
  assert.equal(handleFromName('Ktm Thrift House'), 'ktm_thrift_house');
});
