/**
 * server/db.ts — Prisma Singleton Connection Manager
 *
 * Prevents connection pool exhaustion in development hot-reloads and
 * provides graceful try/catch wrapper guards for local testing offline fallback.
 */

import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const SLOW_QUERY_THRESHOLD_MS = 300;

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.PRISMA_LOG_QUERIES === 'true'
        ? [{ emit: 'event', level: 'query' }, 'error', 'warn']
        : process.env.NODE_ENV === 'development'
          ? [{ emit: 'event', level: 'query' }, 'warn', 'error']
          : [{ emit: 'event', level: 'query' }, 'error'],
  });

if (typeof (db as unknown as { $on?: unknown }).$on === 'function') {
  (db as unknown as { $on: (event: string, cb: (e: { duration: number; query: string }) => void) => void }).$on(
    'query',
    (e: any) => {
      if (e.duration > SLOW_QUERY_THRESHOLD_MS) {
        console.warn(`[SlowQuery >${SLOW_QUERY_THRESHOLD_MS}ms]`, {
          durationMs: e.duration,
          query: e.query.slice(0, 160),
        });
      }
    },
  );
}

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}

export async function safeDbQuery<T>(queryFn: () => Promise<T>, fallbackData: T): Promise<T> {
  const start = Date.now();
  try {
    const result = await queryFn();
    const durationMs = Date.now() - start;
    if (durationMs > SLOW_QUERY_THRESHOLD_MS) {
      console.warn(`[SlowQuery >${SLOW_QUERY_THRESHOLD_MS}ms] safeDbQuery took ${durationMs}ms`);
    }
    return result;
  } catch (error: any) {
    console.warn('⚠️ Database query failed or offline. Returning synthetic fallback dataset.', error);
    return fallbackData;
  }
}
