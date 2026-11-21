import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeAds, type GridAd } from '../src/lib/ads.ts';
import type { ListingCard } from '../src/lib/types.ts';

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `l${i}` }) as ListingCard);
const boost = (id: string): GridAd => ({
  type: 'boost',
  id: `boost-${id}`,
  boostId: `x${id}`,
  listing: { id } as ListingCard,
});
const banner = (id: string): GridAd => ({
  type: 'banner',
  id: `banner-${id}`,
  banner: { id, title: 't', imageUrl: 'u', linkUrl: '#t', sponsor: null },
});
const adAt = (slots: ReturnType<typeof placeAds>) => slots.flatMap((s, i) => (s.ad ? [i] : []));

test('ads go at position 5, then every 12th', () => {
  const slots = placeAds(items(40), [boost('a'), boost('b'), boost('c'), boost('d')]);
  assert.deepEqual(adAt(slots), [4, 16, 28, 40]);
  assert.equal(slots.filter((s) => s.item).length, 40);
});

test('never trails the grid and never shows more ads than given', () => {
  assert.deepEqual(adAt(placeAds(items(4), [boost('a')])), []);
  assert.deepEqual(adAt(placeAds(items(5), [boost('a')])), [4]);
  assert.deepEqual(adAt(placeAds(items(40), [boost('a')])), [4]);
});

test('a search lead ad takes the first row, the rest follow 12 apart', () => {
  assert.deepEqual(adAt(placeAds(items(30), [boost('a'), boost('b')], banner('s'))), [1, 13, 25]);
});

test('a boosted listing already in the results is not shown twice', () => {
  const slots = placeAds(items(20), [boost('l3'), boost('z')]);
  assert.deepEqual(adAt(slots), [4]);
  assert.equal(slots[4]!.ad!.id, 'boost-z');
});

test('no ads leaves items untouched', () => {
  assert.deepEqual(adAt(placeAds(items(10), [])), []);
});
