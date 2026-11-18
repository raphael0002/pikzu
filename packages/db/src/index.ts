import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

export interface CreatePrismaClientOptions {
  url: string;
  /** Pool size per process. Keep total across instances below PgBouncer/PG limits. */
  maxConnections?: number;
  log?: Prisma.LogLevel[];
}

export function createPrismaClient({
  url,
  maxConnections = 10,
  log,
}: CreatePrismaClientOptions): PrismaClient {
  const adapter = new PrismaPg({ connectionString: url, max: maxConnections });
  return new PrismaClient({ adapter, ...(log ? { log } : {}) });
}

/** Client usable inside `$transaction(async (tx) => …)`. */
export type TxClient = Prisma.TransactionClient;
