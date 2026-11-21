import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickRendition } from '../src/lib/media.ts';

const clip = { r1080: '1080', r720: '720', r480: '480', r240: '240' };

test('network rules match Android', () => {
  assert.equal(pickRendition(clip, { dataSaver: true }), '240');
  assert.equal(pickRendition(clip, { hd: true }), '1080');
  assert.equal(pickRendition(clip, { connection: { type: 'wifi' } }), '720');
  assert.equal(pickRendition(clip, { connection: { type: 'cellular' } }), '480');
  assert.equal(pickRendition(clip, { connection: { effectiveType: '3g' } }), '240');
});

test('falls back to what exists', () => {
  assert.equal(pickRendition({ r1080: null, r720: '720', r480: null }, { dataSaver: true }), '720');
  assert.equal(pickRendition({ r1080: null, r720: null, r480: null }, {}), null);
});
