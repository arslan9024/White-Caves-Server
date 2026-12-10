/**
 * V7 Point 103: Inbound Message Deduplication.
 * Bounded TTL cache keyed by WhatsApp `messageId` to prevent duplicate
 * processing on webhook retries or session reconnects.
 */

export class InboundMessageDeduplicator {
  private readonly seen = new Map<string, number>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.ttlMs = options?.ttlMs ?? 5 * 60 * 1000;
    this.maxEntries = options?.maxEntries ?? 10_000;
  }

  /**
   * Returns `true` if `messageId` was already seen within TTL (duplicate),
   * or `false` if this is the first time (and records it).
   */
  isDuplicate(messageId: string, nowMs = Date.now()): boolean {
    const trimmed = messageId.trim();
    if (!trimmed) return false;

    const existingExpiry = this.seen.get(trimmed);
    if (existingExpiry !== undefined && existingExpiry > nowMs) {
      return true;
    }

    if (this.seen.size >= this.maxEntries) {
      this.pruneExpired(nowMs);
      if (this.seen.size >= this.maxEntries) {
        const oldestKey = this.seen.keys().next().value;
        if (oldestKey !== undefined) {
          this.seen.delete(oldestKey);
        }
      }
    }

    this.seen.set(trimmed, nowMs + this.ttlMs);
    return false;
  }

  pruneExpired(nowMs = Date.now()): number {
    let removed = 0;
    for (const [key, expiresAt] of this.seen.entries()) {
      if (expiresAt <= nowMs) {
        this.seen.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  get size(): number {
    return this.seen.size;
  }
}
