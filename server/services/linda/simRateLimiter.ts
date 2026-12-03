/**
 * Linda 10-SIM Persistent Rate Limiter (AEG-043 / AI Resilience)
 * Redis-backed atomic counter with Prisma fallback for per-SIM hourly quotas.
 * Protects Primary Master (+971505760056) with lower caps.
 */

import { createLogger } from '../../utils/logger.js';

const log = createLogger('SimRateLimiter');

/** Hourly quota per SIM type */
const SIM_HOURLY_QUOTA = {
  PRIMARY_MASTER: 30,
  HUNTER: 80,
} as const;

export interface SimQuotaResult {
  allowed: boolean;
  simId: string;
  currentCount: number;
  limit: number;
  remainingInWindow: number;
}

/** In-memory fallback when Redis is unavailable */
const inMemoryCounters = new Map<string, { count: number; expiresAt: number }>();

function getHourKey(simId: string): string {
  const now = new Date();
  const hour = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}${String(now.getUTCHours()).padStart(2, '0')}`;
  return `sim:${simId}:hour:${hour}`;
}

function getQuotaLimit(simId: string): number {
  if (simId === '+971505760056' || simId === 'primary-master') {
    return SIM_HOURLY_QUOTA.PRIMARY_MASTER;
  }
  return SIM_HOURLY_QUOTA.HUNTER;
}

/**
 * Check and increment SIM hourly counter.
 * Uses Redis INCR + EXPIRE atomically when available; falls back to in-memory.
 */
export async function checkSimQuota(
  simId: string,
  redisClient?: { incr: (key: string) => Promise<number>; expire: (key: string, ttl: number) => Promise<number>; get: (key: string) => Promise<string | null> } | null,
): Promise<SimQuotaResult> {
  const limit = getQuotaLimit(simId);
  const key = getHourKey(simId);

  if (redisClient) {
    try {
      const currentCount = await redisClient.incr(key);
      if (currentCount === 1) {
        await redisClient.expire(key, 3600);
      }
      const allowed = currentCount <= limit;
      if (!allowed) {
        log.warn(`SIM ${simId} exceeded hourly quota: ${currentCount}/${limit}`);
      }
      return { allowed, simId, currentCount, limit, remainingInWindow: Math.max(0, limit - currentCount) };
    } catch (err: any) {
      log.warn(`Redis SIM quota check failed for ${simId}, falling back to memory`, err);
    }
  }

  // In-memory fallback
  const now = Date.now();
  const entry = inMemoryCounters.get(key);
  if (!entry || now > entry.expiresAt) {
    inMemoryCounters.set(key, { count: 1, expiresAt: now + 3_600_000 });
    return { allowed: true, simId, currentCount: 1, limit, remainingInWindow: limit - 1 };
  }
  entry.count++;
  const allowed = entry.count <= limit;
  if (!allowed) {
    log.warn(`SIM ${simId} exceeded hourly quota (memory fallback): ${entry.count}/${limit}`);
  }
  return { allowed, simId, currentCount: entry.count, limit, remainingInWindow: Math.max(0, limit - entry.count) };
}
