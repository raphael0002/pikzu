import { createSign } from 'node:crypto';
import { requestJson, type FetchLike } from './errors.js';

export interface ConnectIpsConfig {
  merchantId: string;
  appId: string;
  appName: string;
  appPassword: string;
  /** Creditor private key in PEM (extract from the .pfx NCHL issues). */
  privateKeyPem: string;
  gatewayUrl: string;
  validateUrl: string;
}

export const CONNECTIPS_UAT = {
  gatewayUrl: 'https://uat.connectips.com/connectipswebgw/loginpage',
  validateUrl: 'https://uat.connectips.com/connectipswebws/api/creditor/validatetxn',
};

/** RSA-SHA256 signature of the message with the creditor key, base64. */
export function connectIpsToken(privateKeyPem: string, message: string): string {
  return createSign('RSA-SHA256').update(message).sign(privateKeyPem, 'base64');
}

function ddmmyyyy(date: Date): string {
  // ConnectIPS expects the Nepal calendar day (UTC+05:45) in dd-MM-yyyy.
  const npt = new Date(date.getTime() + (5 * 60 + 45) * 60_000);
  const dd = String(npt.getUTCDate()).padStart(2, '0');
  const mm = String(npt.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${npt.getUTCFullYear()}`;
}

export function buildConnectIpsForm(
  config: ConnectIpsConfig,
  input: {
    txnId: string;
    amountPaisa: number;
    referenceId: string;
    remarks: string;
    particulars: string;
    txnDate?: Date;
  },
): { action: string; fields: Record<string, string> } {
  const fields: Record<string, string> = {
    MERCHANTID: config.merchantId,
    APPID: config.appId,
    APPNAME: config.appName,
    TXNID: input.txnId,
    TXNDATE: ddmmyyyy(input.txnDate ?? new Date()),
    TXNCRNCY: 'NPR',
    TXNAMT: String(input.amountPaisa),
    REFERENCEID: input.referenceId,
    REMARKS: input.remarks,
    PARTICULARS: input.particulars,
  };
  const message = `${Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .join(',')},TOKEN=TOKEN`;
  fields.TOKEN = connectIpsToken(config.privateKeyPem, message);
  return { action: config.gatewayUrl, fields };
}

/** Server-to-server validation after the buyer returns. Only SUCCESS is a capture. */
export async function validateConnectIps(
  config: ConnectIpsConfig,
  input: { txnId: string; amountPaisa: number },
  fetchImpl: FetchLike = fetch,
): Promise<{ status: 'SUCCESS' | 'FAILED' | 'ERROR'; description: string }> {
  const token = connectIpsToken(
    config.privateKeyPem,
    `MERCHANTID=${config.merchantId},APPID=${config.appId},REFERENCEID=${input.txnId},TXNAMT=${input.amountPaisa}`,
  );
  const body = await requestJson<{ status: 'SUCCESS' | 'FAILED' | 'ERROR'; statusDesc: string }>(
    'connectips',
    fetchImpl,
    config.validateUrl,
    {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${config.appId}:${config.appPassword}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        merchantId: Number(config.merchantId),
        appId: config.appId,
        referenceId: input.txnId,
        txnAmt: input.amountPaisa,
        token,
      }),
    },
  );
  return { status: body.status, description: body.statusDesc };
}
