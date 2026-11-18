import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient, type Prisma, type TxClient } from '@pikzu/db';

export interface OutboxMessage<T = Record<string, unknown>> {
  id: bigint;
  topic: string;
  aggregateId: string;
  payload: T;
  attempts: number;
}

export type OutboxHandler = (message: OutboxMessage) => Promise<void>;

const MAX_BACKOFF_SEC = 60 * 60;

/**
 * Transactional outbox. `publish` must run inside the same Prisma transaction as the
 * state change so an event exists if and only if the change committed.
 * Handlers are registered by modules in `onModuleInit` and must be idempotent
 * (delivery is at-least-once).
 */
@Injectable()
export class Outbox {
  private readonly logger = new Logger(Outbox.name);
  private readonly handlers = new Map<string, OutboxHandler[]>();

  constructor(private readonly db: PrismaClient) {}

  async publish(
    tx: TxClient,
    topic: string,
    aggregateId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await tx.outboxEvent.create({ data: { topic, aggregateId, payload: payload as Prisma.InputJsonObject } });
  }

  on(topic: string, handler: OutboxHandler): void {
    this.handlers.set(topic, [...(this.handlers.get(topic) ?? []), handler]);
  }

  /**
   * Claims a batch with SKIP LOCKED (safe across many worker processes), runs handlers,
   * then marks success or schedules a retry with exponential backoff.
   * Returns the number of messages processed.
   */
  async dispatchBatch(limit = 50): Promise<number> {
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          {
            id: bigint;
            topic: string;
            aggregate_id: string;
            payload: Record<string, unknown>;
            attempts: number;
          }[]
        >`SELECT id, topic, aggregate_id, payload, attempts FROM outbox
          WHERE published_at IS NULL AND available_at <= now()
          ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED`;

        for (const row of rows) {
          const message: OutboxMessage = {
            id: row.id,
            topic: row.topic,
            aggregateId: row.aggregate_id,
            payload: row.payload,
            attempts: row.attempts,
          };
          try {
            for (const handler of this.handlers.get(row.topic) ?? []) await handler(message);
            await tx.$executeRaw`UPDATE outbox SET published_at = now(), last_error = NULL WHERE id = ${row.id}`;
          } catch (error) {
            const attempts = row.attempts + 1;
            const delaySec = Math.min(2 ** attempts * 5, MAX_BACKOFF_SEC);
            const reason = error instanceof Error ? error.message : String(error);
            this.logger.warn(`outbox ${row.topic}#${row.id} failed (attempt ${attempts}): ${reason}`);
            await tx.$executeRaw`UPDATE outbox SET attempts = ${attempts}, last_error = ${reason.slice(0, 1000)},
              available_at = now() + make_interval(secs => ${delaySec}) WHERE id = ${row.id}`;
          }
        }
        return rows.length;
      },
      { timeout: 60_000 },
    );
  }

  /** Drains everything currently due (tests, admin "flush"). */
  async drain(): Promise<void> {
    while ((await this.dispatchBatch()) > 0) {
      /* keep going */
    }
  }
}
