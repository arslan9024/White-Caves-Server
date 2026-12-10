import { describe, it, expect } from 'vitest';
import { InboundMessageDeduplicator } from './inboundDeduplicator.js';

describe('InboundMessageDeduplicator (V7 Point 103)', () => {
  it('detects duplicate messageIds within TTL and allows after expiry', () => {
    const dedup = new InboundMessageDeduplicator({ ttlMs: 1000, maxEntries: 100 });

    expect(dedup.isDuplicate('msg-1', 1000)).toBe(false);
    expect(dedup.isDuplicate('msg-1', 1500)).toBe(true);
    expect(dedup.isDuplicate('msg-1', 2001)).toBe(false);
  });

  it('evicts oldest entries when maxEntries is reached', () => {
    const dedup = new InboundMessageDeduplicator({ ttlMs: 60_000, maxEntries: 2 });

    expect(dedup.isDuplicate('msg-a', 100)).toBe(false);
    expect(dedup.isDuplicate('msg-b', 101)).toBe(false);
    expect(dedup.isDuplicate('msg-c', 102)).toBe(false);

    expect(dedup.size).toBe(2);
    expect(dedup.isDuplicate('msg-a', 103)).toBe(false);
  });
});
