import { Injectable } from '@nestjs/common';
import { PrismaClient, type Prisma, type TxClient } from '@pikzu/db';

export interface AuditEntry {
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

/** Append-only record of staff and security-relevant actions (kept 5 years). */
@Injectable()
export class AuditService {
  constructor(private readonly db: PrismaClient) {}

  async record(entry: AuditEntry, tx?: TxClient): Promise<void> {
    await (tx ?? this.db).auditLog.create({
      data: {
        actorUserId: entry.actorUserId,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        metadata: (entry.metadata ?? {}) as Prisma.InputJsonObject,
        ip: entry.ip ?? null,
      },
    });
  }
}
