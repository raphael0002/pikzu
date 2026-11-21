import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  apiSearchParams,
  filterCount,
  parseSearch,
  priceLabel,
  serializeSearch,
} from '../src/lib/search-filters.ts';

test('round-trips through the URL and drops defaults', () => {
  const s = parseSearch(new URLSearchParams('q=jacket&tab=videos&size=M&min=500&max=2000&sort=newest'));
  assert.deepEqual(s, { q: 'jacket', tab: 'videos', sort: 'newest', size: 'M', min: 500, max: 2000 });
  assert.equal(serializeSearch(s), 'q=jacket&tab=videos&size=M&min=500&max=2000&sort=newest');
  assert.equal(serializeSearch(parseSearch(new URLSearchParams('q=a&tab=top&sort=relevance'))), 'q=a');
});

test('rejects junk values', () => {
  const s = parseSearch(new URLSearchParams('tab=evil&sort=drop&min=-5&max=abc'));
  assert.equal(s.tab, 'top');
  assert.equal(s.sort, 'relevance');
  assert.equal(s.min, undefined);
  assert.equal(s.max, undefined);
});

test('API params use paisa', () => {
  const p = apiSearchParams(parseSearch(new URLSearchParams('q=x&max=2000')), 24);
  assert.equal(p.get('maxPrice'), '200000');
  assert.equal(p.get('offset'), '24');
});

test('labels and counts', () => {
  assert.equal(priceLabel(undefined, 2000), 'Under Rs 2,000');
  assert.equal(priceLabel(500, 2000), 'Rs 500–2,000');
  assert.equal(filterCount(parseSearch(new URLSearchParams('size=M&max=1000&sort=newest'))), 3);
});
