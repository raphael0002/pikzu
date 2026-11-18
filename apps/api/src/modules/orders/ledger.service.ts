import { Injectable } from '@nestjs/common';
import { PrismaClient, type TxClient } from '@pikzu/db';
import type { Line } from './ledger-postings.js';

/**
 * Writes postings to the double-entry ledger. Idempotent per `idempotencyKey`
 * (e.g. `capture:<orderId>`), so a retried webhook or job never double-books.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly db: PrismaClient) {}

  async post(
    tx: TxClient,
    input: { kind: string; orderId?: string | null; idempotencyKey: string; memo?: string; lines: Line[] },
  ): Promise<string> {
    const existing = await tx.ledgerTransaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: { id: true },
    });
    if (existing) return existing.id;

    const accountIds = new Map<string, string>();
    for (const { account } of input.lines) {
      const key = `${account.code}|${account.ownerId}`;
      if (accountIds.has(key)) continue;
      const row = await tx.ledgerAccount.upsert({
        where: { code_ownerId: { code: account.code, ownerId: account.ownerId } },
        create: { code: account.code, ownerId: account.ownerId },
        update: {},
        select: { id: true },
      });
      accountIds.set(key, row.id);
    }

    const created = await tx.ledgerTransaction.create({
      data: {
        kind: input.kind,
        orderId: input.orderId ?? null,
        idempotencyKey: input.idempotencyKey,
        memo: input.memo ?? null,
        entries: {
          create: input.lines.map((l) => ({
            accountId: accountIds.get(`${l.account.code}|${l.account.ownerId}`)!,
            amount: l.amount,
            orderId: input.orderId ?? null,
          })),
        },
      },
      select: { id: true },
    });
    return created.id;
  }

  /** Signed balance (debits positive). Liabilities show negative balances. */
  async balance(code: string, ownerId = ''): Promise<bigint> {
    const rows = await this.db.$queryRaw<{ total: bigint | null }[]>`
      SELECT SUM(e.amount)::bigint AS total FROM ledger_entries e
      JOIN ledger_accounts a ON a.id = e.account_id
      WHERE a.code = ${code} AND a.owner_id = ${ownerId}`;
    return rows[0]?.total ?? 0n;
  }
}
