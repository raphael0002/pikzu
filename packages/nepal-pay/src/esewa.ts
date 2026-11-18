import { createHmac, timingSafeEqual } from 'node:crypto';
import { GatewayError, paisaToRupees, requestJson, rupeesToPaisa, type FetchLike } from './errors.js';

export interface EsewaConfig {
  productCode: string;
  secretKey: string;
  formUrl: string;
  statusUrl: string;
}

/** Public sandbox credentials from developer.esewa.com.np (not secret). */
export const ESEWA_SANDBOX: EsewaConfig = {
  productCode: 'EPAYTEST',
  secretKey: '8gBm/:&EnhH.1/q',
  formUrl: 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
  statusUrl: 'https://rc.esewa.com.np/api/epay/transaction/status/',
};

export const ESEWA_PRODUCTION_URLS = {
  formUrl: 'https://epay.esewa.com.np/api/epay/main/v2/form',
  statusUrl: 'https://epay.esewa.com.np/api/epay/transaction/status/',
};

const REQUEST_SIGNED_FIELDS = ['total_amount', 'transaction_uuid', 'product_code'];

/** HMAC-SHA256 over "field=value,field=value" in the given order, base64. */
export function signEsewa(
  secretKey: string,
  fields: Record<string, string>,
  signedFieldNames: string[],
): string {
  const message = signedFieldNames.map((name) => `${name}=${fields[name] ?? ''}`).join(',');
  return createHmac('sha256', secretKey).update(message).digest('base64');
}

export interface EsewaForm {
  action: string;
  fields: Record<string, string>;
}

/** Fields for an auto-submitted POST form. Our total already includes fee + delivery. */
export function buildEsewaForm(
  config: EsewaConfig,
  input: { amountPaisa: number; transactionUuid: string; successUrl: string; failureUrl: string },
): EsewaForm {
  if (!/^[A-Za-z0-9-]+$/.test(input.transactionUuid))
    throw new Error('transaction_uuid must be alphanumeric/hyphen');
  const amount = paisaToRupees(input.amountPaisa);
  const fields: Record<string, string> = {
    amount,
    tax_amount: '0',
    product_service_charge: '0',
    product_delivery_charge: '0',
    total_amount: amount,
    transaction_uuid: input.transactionUuid,
    product_code: config.productCode,
    success_url: input.successUrl,
    failure_url: input.failureUrl,
    signed_field_names: REQUEST_SIGNED_FIELDS.join(','),
  };
  fields.signature = signEsewa(config.secretKey, fields, REQUEST_SIGNED_FIELDS);
  return { action: config.formUrl, fields };
}

export interface EsewaCallback {
  transactionUuid: string;
  transactionCode: string;
  status: string;
  totalAmountPaisa: number;
}

/**
 * Verifies the base64 JSON `data` eSewa appends to success_url. A valid signature only
 * proves eSewa sent it; the caller must still run `checkEsewaStatus` before trusting it.
 */
export function verifyEsewaCallback(config: EsewaConfig, data: string): EsewaCallback {
  let payload: Record<string, string>;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64').toString('utf8')) as Record<string, string>;
  } catch {
    throw new GatewayError('esewa', 'callback data is not base64 JSON', false);
  }
  const names = String(payload.signed_field_names ?? '')
    .split(',')
    .filter(Boolean);
  if (!names.length || !payload.signature) throw new GatewayError('esewa', 'callback is unsigned', false);

  const expected = Buffer.from(signEsewa(config.secretKey, payload, names));
  const actual = Buffer.from(String(payload.signature));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new GatewayError('esewa', 'callback signature mismatch', false);
  }
  if (payload.product_code !== config.productCode)
    throw new GatewayError('esewa', 'callback product_code mismatch', false);

  return {
    transactionUuid: String(payload.transaction_uuid),
    transactionCode: String(payload.transaction_code ?? ''),
    status: String(payload.status),
    totalAmountPaisa: rupeesToPaisa(payload.total_amount ?? '0'),
  };
}

export type EsewaStatus =
  'COMPLETE' | 'PENDING' | 'FULL_REFUND' | 'PARTIAL_REFUND' | 'AMBIGUOUS' | 'NOT_FOUND' | 'CANCELED';

/** Authoritative server-to-server status for a transaction_uuid + amount. */
export async function checkEsewaStatus(
  config: EsewaConfig,
  input: { transactionUuid: string; amountPaisa: number },
  fetchImpl: FetchLike = fetch,
): Promise<{ status: EsewaStatus; refId: string | null; totalAmountPaisa: number }> {
  const url = new URL(config.statusUrl);
  url.searchParams.set('product_code', config.productCode);
  url.searchParams.set('total_amount', paisaToRupees(input.amountPaisa));
  url.searchParams.set('transaction_uuid', input.transactionUuid);
  const body = await requestJson<{
    status: EsewaStatus;
    ref_id: string | null;
    total_amount: number | string;
  }>('esewa', fetchImpl, url.toString());
  return {
    status: body.status,
    refId: body.ref_id ?? null,
    totalAmountPaisa: rupeesToPaisa(body.total_amount ?? 0),
  };
}
