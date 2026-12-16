/**
 * @file server/utils/summaryCountCache.fp.ts
 * @description Short-TTL Stale-While-Revalidate cache with in-flight request deduplication
 *              for dashboard and summary count aggregations.
 * @compliance AEG-042 (< 350 lines)
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 12_000;
const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function getOrComputeSummary<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS
): Promise<T> {
  const now = Date.now();
  const cached = cache.get(key) as CacheEntry<T> | undefined;

  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const existingInflight = inflight.get(key) as Promise<T> | undefined;
  if (existingInflight) {
    return cached ? cached.value : existingInflight;
  }

  const promise = fetcher()
    .then(value => {
      cache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);

  // Stale-while-revalidate: return stale value immediately if available
  if (cached) {
    return cached.value;
  }

  return promise;
}

export function invalidateSummaryCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}
