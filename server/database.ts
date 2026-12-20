/**
 * Database Connection Setup
 * MongoDB connection via Prisma ORM
 */

import { PrismaClient } from '@prisma/client';
import { DATABASE_URL } from './config/env.js';
import { createLogger } from './utils/logger.js';
import { invalidateSummaryCache } from './utils/summaryCountCache.fp.js';
import {
  registerLeadScoringMiddleware,
  handleLeadScoringOperation,
} from './services/ai/leadScoringMiddleware.js';
import { CONNECTION_POOL_CONFIG, tuneMongoConnectionString } from './config/connectionPool.js';

const log = createLogger('Database');
const SLOW_QUERY_THRESHOLD_MS = Number(process.env.SLOW_QUERY_THRESHOLD_MS ?? 1000);

if (DATABASE_URL) {
  process.env.DATABASE_URL = tuneMongoConnectionString(DATABASE_URL);
}

type PrismaLikeError = { code?: string; errorCode?: string };

const getPrismaErrorCode = (error: unknown): string | null => {
  if (!error || typeof error !== 'object') return null;
  const candidate = error as PrismaLikeError;
  if (typeof candidate.code === 'string') return candidate.code;
  if (typeof candidate.errorCode === 'string') return candidate.errorCode;
  return null;
};

let prisma: PrismaClient;

// Check if there's already a prisma instance in development
if (process.env.NODE_ENV === 'production') {
  prisma = new PrismaClient();
} else {
  if (!global.prisma) {
    global.prisma = new PrismaClient({
      log:
        process.env.PRISMA_LOG_QUERIES === 'true'
          ? ['query', 'info', 'warn', 'error']
          : process.env.NODE_ENV === 'development'
            ? ['warn', 'error']
            : ['error'],
    });
  }
  prisma = global.prisma;
}

// Slow-query + Lead-scoring extension
// Note: Prisma 5+ removed $use; we now use $extends (Prisma Client Extensions).
// The extended type is cast back to PrismaClient so downstream code keeps its types.
if (typeof prisma.$extends === 'function') {
  const prismaWithExtensions = prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({
          model,
          operation,
          args,
          query,
        }: {
          model: string;
          operation: string;
          args: unknown;
          query: (args: unknown) => Promise<unknown>;
        }) {
          const before = Date.now();
          const result = await query(args);
          const elapsed = Date.now() - before;
          if (elapsed > SLOW_QUERY_THRESHOLD_MS) {
            log.warn(`Slow query detected: ${model}.${operation}`, {
              model,
              action: operation,
              elapsedMs: elapsed,
            });
          }
          handleLeadScoringOperation(model, operation, args, result);
          if (
            (model === 'Offer' || model === 'Commission' || model === 'Viewing') &&
            (operation === 'create' ||
              operation === 'createMany' ||
              operation === 'update' ||
              operation === 'updateMany' ||
              operation === 'upsert' ||
              operation === 'delete' ||
              operation === 'deleteMany')
          ) {
            invalidateSummaryCache();
          }
          return result;
        },
      },
    },
  });
  // Re-assign: cast to base PrismaClient to keep downstream type compatibility
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prisma = prismaWithExtensions as any;
}

// Register real-time lead scoring middleware (Phase 4A)
registerLeadScoringMiddleware(prisma);

// Global type augmentation for TypeScript
declare global {
  var prisma: PrismaClient | undefined;
}

/**
 * Connect to MongoDB database
 * FIX 09 (AEGIS): Retry with exponential backoff (max 3 attempts)
 */
export const connectDatabase = async (): Promise<void> => {
  const MAX_RETRIES = process.env.NODE_ENV === 'test' || process.env.VITEST ? 1 : 3;
  let attempt = 0;

  while (attempt < MAX_RETRIES) {
    try {
      await prisma.$connect();
      log.info('Prisma connected to database');
      log.info('Database health check passed');
      return;
    } catch (error: any) {
      attempt++;
      const errorCode = getPrismaErrorCode(error);

      if (errorCode === 'P1001') {
        log.warn(`Database server unreachable (P1001) — attempt ${attempt}/${MAX_RETRIES}`);
      } else {
        log.error(`Database connection failed — attempt ${attempt}/${MAX_RETRIES}`, error);
      }

      if (attempt >= MAX_RETRIES) {
        log.error(`All ${MAX_RETRIES} connection attempts exhausted — giving up`);
        throw error;
      }

      // Exponential backoff: 1s, 2s, 4s
      const delayMs = Math.pow(2, attempt - 1) * 1000;
      log.info(`Retrying database connection in ${delayMs}ms...`);
      await new Promise((resolve: any) => setTimeout(resolve, delayMs));
    }
  }
};

const TRANSIENT_DB_ERROR_CODES = new Set([
  'P1001', 'P1002', 'P1008', 'P1017', 'P2024',
  'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND',
]);

export const isTransientDatabaseError = (error: unknown): boolean => {
  const code = getPrismaErrorCode(error);
  if (code && TRANSIENT_DB_ERROR_CODES.has(code)) return true;
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /(P1001|P1002|P1017|ECONNRESET|ETIMEDOUT|EPIPE|Server selection timed out|Connection closed|socket hang up)/i.test(msg);
};

let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

export const startPrismaKeepAlive = (intervalMs = 60_000): void => {
  if (keepAliveTimer || process.env.NODE_ENV === 'test' || process.env.VITEST) return;
  keepAliveTimer = setInterval(async () => {
    try {
      await prisma.property.findFirst({ select: { id: true } });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      log.warn(`[DatabaseKeepAlive] Ping failed (${msg}) — attempting Prisma reconnect`);
      try {
        await prisma.$disconnect().catch(() => {});
        await prisma.$connect();
        log.info('[DatabaseKeepAlive] Prisma reconnected successfully');
      } catch (reconnErr: unknown) {
        log.warn('[DatabaseKeepAlive] Prisma reconnect deferred', {
          error: reconnErr instanceof Error ? reconnErr.message : String(reconnErr),
        });
      }
    }
  }, intervalMs);
  keepAliveTimer.unref?.();
};

export const stopPrismaKeepAlive = (): void => {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
};

/**
 * Disconnect from database
 */
export const disconnectDatabase = async (): Promise<void> => {
  stopPrismaKeepAlive();
  await prisma.$disconnect();
  log.info('Prisma disconnected from MongoDB');
};

// Connection Pooling Guard: clean disconnect on nodemon SIGUSR2 / exit signals
const cleanupDb = async (signal: string) => {
  try {
    await prisma.$disconnect();
    log.info(`Cleaned up Prisma database connection on ${signal}.`);
  } catch (err: any) {
    log.error(`Failed to disconnect Prisma on ${signal}`, err);
  }
};

process.once('SIGUSR2', async () => {
  await cleanupDb('SIGUSR2');
  process.kill(process.pid, 'SIGUSR2');
});

export { prisma, CONNECTION_POOL_CONFIG };
