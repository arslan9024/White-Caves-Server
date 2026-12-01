// @ts-nocheck
  /**
   * Clear entire cache pool.
   */
export async function clearHelper(cache: any): Promise<void> {
    if (cache.isTestBypass()) return;

    if (cache.connected && cache.client) {
      try {
        await cache.client.flushdb();
      } catch (err: unknown) {
        cache.log.warn('Redis flushdb failed:', (err as Error).message);
      }
    }
    cache.memoryCache.clear();
  }

  /**
   * Check if the Redis connection is healthy.
   */
export async function pingHelper(cache: any): Promise<{ healthy: boolean; latencyMs: number }> {
    if (cache.connected && cache.client) {
      try {
        const start = Date.now();
        await cache.client.ping();
        return { healthy: true, latencyMs: Date.now() - start };
      } catch {
        return { healthy: false, latencyMs: 0 };
      }
    }
    return { healthy: false, latencyMs: 0 };
  }

  /**
   * Returns live cache telemetry, offload metrics, and DB connection pool sizing status.
   */
export function getStatsHelper(cache: any, poolConfig: any, avgDbMs: number) {
    const total = cache.hitsCount + cache.missesCount;
    const hitRate = total > 0 ? `${((cache.hitsCount / total) * 100).toFixed(1)}%` : '0.0%';

    return {
      hits: cache.hitsCount,
      misses: cache.missesCount,
      totalRequests: total,
      hitRate,
      dbQueriesSaved: cache.dbQueriesSavedCount,
      estimatedDbLatencySavedMs: cache.dbQueriesSavedCount * avgDbMs,
      activeKeys: cache.memoryCache.size,
      backend: cache.connected ? 'redis' : 'memory',
      redisConnected: cache.connected,
      poolConfig: poolConfig,
    };
  }

  /**
   * Reset stats counters (useful in tests and benchmark runs).
   */
export function resetStatsHelper(cache: any): void {
    cache.hitsCount = 0;
    cache.missesCount = 0;
    cache.dbQueriesSavedCount = 0;
  }

export function getIsAvailableHelper(cache: any): boolean {
    return cache.connected;
  }

  /**
   * Gracefully disconnect Redis and clear in-memory cache.
   */
export async function disconnectHelper(cache: any): Promise<void> {
    if (cache.cleanupTimer) {
      clearInterval(cache.cleanupTimer);
      cache.cleanupTimer = null;
    }
    cache.memoryCache.clear();
    if (cache.client && cache.connected) {
      try {
        await cache.client.quit();
        cache.connected = false;
        cache.log.info('Redis cache client disconnected gracefully');
      } catch (err) {
        cache.log.warn('Redis disconnect error:', (err as Error).message);
      }
    }
  }
