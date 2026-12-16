/**
 * ttlQueryCache.ts — In-memory TTL cache (12s default) with in-flight request
 * deduplication and prefix-based mutation invalidation.
 * AEG-042 (<350 lines)
 */

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

export class TtlQueryCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly defaultTtlMs = 12_000) {}

  async getOrCompute<T>(
    key: string,
    compute: () => Promise<T>,
    ttlMs = this.defaultTtlMs,
  ): Promise<T> {
    const now = Date.now();
    const cached = this.store.get(key) as CacheEntry<T> | undefined;
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }

    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const promise = compute()
      .then((value) => {
        this.store.set(key, { value, expiresAtMs: Date.now() + ttlMs });
        this.inFlight.delete(key);
        return value;
      })
      .catch((err) => {
        this.inFlight.delete(key);
        throw err;
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }
}

export const dbQueryTtlCache = new TtlQueryCache(12_000);
