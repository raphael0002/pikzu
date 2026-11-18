import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient, type CourierCode } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import type { AuthUser } from '../identity/decorators.js';
import { codRemitted } from '../orders/ledger-postings.js';
import { LedgerService } from '../orders/ledger.service.js';

export interface RemittanceInput {
  courier: CourierCode;
  reference: string;
  receivedAt: Date;
  items: { orderNumber: string; collectedPaisa: number; deductionPaisa: number }[];
}

const REMITTABLE_STATES = ['DELIVERED', 'RELEASED', 'DISPUTED', 'REFUNDED'] as const;

/**
 * Records a courier's COD settlement against the orders it covers and moves the cash
 * from the courier receivable to our bank in the ledger (Pathao advertises 24 h).
 */
@Injectable()
export class CodRemittanceService {
  constructor(
    private readonly db: PrismaClient,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async record(staff: AuthUser, input: RemittanceInput, ip?: string) {
    const orders = await this.db.order.findMany({
      where: { number: { in: input.items.map((i) => i.orderNumber) } },
      select: { id: true, number: true, paymentMethod: true, courier: true, state: true, totalPaisa: true },
    });
    const byNumber = new Map(orders.map((o) => [o.number, o]));
    for (const item of input.items) {
      const order = byNumber.get(item.orderNumber);
      if (!order || order.paymentMethod !== 'cod' || order.courier !== input.courier) {
        throw new UnprocessableEntityException({
          message: `${item.orderNumber} is not a ${input.courier} COD order`,
          code: 'NOT_COD_ORDER',
        });
      }
      if (!(REMITTABLE_STATES as readonly string[]).includes(order.state)) {
        throw new UnprocessableEntityException({
          message: `${item.orderNumber} has not been delivered`,
          code: 'NOT_DELIVERED',
        });
      }
      if (item.deductionPaisa > item.collectedPaisa) {
        throw new UnprocessableEntityException({
          message: `${item.orderNumber}: deduction exceeds collection`,
          code: 'BAD_DEDUCTION',
        });
      }
    }

    const collected = input.items.reduce((s, i) => s + i.collectedPaisa, 0);
    const deductions = input.items.reduce((s, i) => s + i.deductionPaisa, 0);
    const existing = await this.db.codRemittance.findUnique({
      where: { courier_reference: { courier: input.courier, reference: input.reference } },
    });
    if (existing)
      throw new ConflictException({
        message: 'This remittance is already recorded',
        code: 'REMITTANCE_EXISTS',
      });

    const remittance = await this.db.$transaction(async (tx) => {
      const created = await tx.codRemittance.create({
        data: {
          courier: input.courier,
          reference: input.reference,
          remittedPaisa: BigInt(collected - deductions),
          deductionsPaisa: BigInt(deductions),
          receivedAt: input.receivedAt,
          items: {
            create: input.items.map((i) => ({
              orderId: byNumber.get(i.orderNumber)!.id,
              collectedPaisa: i.collectedPaisa,
              deductionPaisa: i.deductionPaisa,
            })),
          },
        },
      });
      await this.ledger.post(tx, {
        kind: 'cod_remitted',
        idempotencyKey: `remit:${input.courier}:${input.reference}`,
        lines: codRemitted({ courier: input.courier, collectedPaisa: collected, deductionPaisa: deductions }),
      });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: 'cod.remittance',
          targetType: 'cod_remittance',
          targetId: created.id,
          metadata: { courier: input.courier, reference: input.reference, collected, deductions },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
      return created;
    });
    return {
      id: remittance.id,
      courier: remittance.courier,
      reference: remittance.reference,
      remittedPaisa: Number(remittance.remittedPaisa),
      deductionsPaisa: Number(remittance.deductionsPaisa),
      orders: input.items.length,
    };
  }
}
