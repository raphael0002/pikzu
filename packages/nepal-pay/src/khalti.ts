import { requestJson, type FetchLike } from './errors.js';

export const KHALTI_SANDBOX_URL = 'https://dev.khalti.com/api/v2';
export const KHALTI_PRODUCTION_URL = 'https://khalti.com/api/v2';

export interface KhaltiConfig {
  secretKey: string;
  baseUrl: string;
}

const headers = (config: KhaltiConfig) => ({
  authorization: `Key ${config.secretKey}`,
  'content-type': 'application/json',
});

/** KPG-2 initiate. Amounts are in paisa. Redirect the buyer to `paymentUrl`. */
export async function initiateKhalti(
  config: KhaltiConfig,
  input: {
    amountPaisa: number;
    purchaseOrderId: string;
    purchaseOrderName: string;
    returnUrl: string;
    websiteUrl: string;
    customer?: { name?: string; email?: string; phone?: string };
  },
  fetchImpl: FetchLike = fetch,
): Promise<{ pidx: string; paymentUrl: string; expiresAt: string }> {
  const body = await requestJson<{ pidx: string; payment_url: string; expires_at: string }>(
    'khalti',
    fetchImpl,
    `${config.baseUrl}/epayment/initiate/`,
    {
      method: 'POST',
      headers: headers(config),
      body: JSON.stringify({
        return_url: input.returnUrl,
        website_url: input.websiteUrl,
        amount: input.amountPaisa,
        purchase_order_id: input.purchaseOrderId,
        purchase_order_name: input.purchaseOrderName,
        ...(input.customer ? { customer_info: input.customer } : {}),
      }),
    },
  );
  return { pidx: body.pidx, paymentUrl: body.payment_url, expiresAt: body.expires_at };
}

export type KhaltiStatus =
  'Completed' | 'Pending' | 'Initiated' | 'Refunded' | 'Partially Refunded' | 'Expired' | 'User canceled';

/** Authoritative status. Only `Completed` with a matching amount is a capture. */
export async function lookupKhalti(
  config: KhaltiConfig,
  pidx: string,
  fetchImpl: FetchLike = fetch,
): Promise<{
  status: KhaltiStatus;
  totalAmountPaisa: number;
  transactionId: string | null;
  refunded: boolean;
}> {
  const body = await requestJson<{
    status: KhaltiStatus;
    total_amount: number;
    transaction_id: string | null;
    refunded: boolean;
  }>('khalti', fetchImpl, `${config.baseUrl}/epayment/lookup/`, {
    method: 'POST',
    headers: headers(config),
    body: JSON.stringify({ pidx }),
  });
  return {
    status: body.status,
    totalAmountPaisa: Number(body.total_amount),
    transactionId: body.transaction_id ?? null,
    refunded: Boolean(body.refunded),
  };
}
