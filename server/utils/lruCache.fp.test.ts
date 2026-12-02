import { describe, it, expect } from 'vitest';
import { LruTtlCache } from './lruCache.fp.js';

describe('lruCache.fp — In-Memory LRU + TTL Cache', () => {
  it('evicts least-recently-used entries and respects TTL', () => {
    const cache = new LruTtlCache<string, number>(2, 1000);
    cache.set('a', 1, 1000, 100);
    cache.set('b', 2, 1000, 100);
    expect(cache.get('a', 200)).toBe(1);
    cache.set('c', 3, 1000, 200); // evicts 'b'
    expect(cache.get('b', 200)).toBeUndefined();
    expect(cache.get('a', 1500)).toBeUndefined(); // expired
  });
});
