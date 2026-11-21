import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EMPTY_ADDRESS,
  addressErrors,
  normalizePromo,
  toAddressBody,
  toAddressDraft,
} from '../src/lib/address.ts';

const good = {
  ...EMPTY_ADDRESS,
  recipientName: 'Sita',
  phone: '9812345678',
  ward: '4',
  tole: 'Baneshwor',
  landmark: 'Near Bhatbhateni',
};

test('a complete Nepal address is valid', () => {
  assert.deepEqual(addressErrors(good), {});
});

test('mobile, ward and landmark rules match the app', () => {
  assert.ok(addressErrors({ ...good, phone: '9512345678' }).phone);
  assert.ok(addressErrors({ ...good, phone: '981234567' }).phone);
  assert.ok(addressErrors({ ...good, ward: '36' }).ward);
  assert.ok(addressErrors({ ...good, province: '8' }).province);
  assert.ok(addressErrors({ ...good, landmark: 'ab' }).landmark);
});

test('a saved address round-trips through the edit form unchanged', () => {
  const body = toAddressBody(good);
  assert.deepEqual(toAddressBody(toAddressDraft(body)), body);
  assert.deepEqual(addressErrors(toAddressDraft(body)), {});
});

test('promo codes are uppercase and capped', () => {
  assert.equal(normalizePromo('dashain 20%'), 'DASHAIN20');
  assert.equal(normalizePromo('a'.repeat(30)).length, 20);
});
