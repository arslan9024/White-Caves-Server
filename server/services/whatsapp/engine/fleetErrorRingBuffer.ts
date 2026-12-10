/**
 * Deduplicated Error Ring Buffer per SIM (Point 76 / AEG-042)
 * Keeps the last 100 unique errors per SIM with occurrence counts
 * (e.g. "[x14] Evaluation failed") so TUI logs stay readable.
 */

export interface RingErrorEntry {
  message: string;
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
}

const DEFAULT_MAX_ENTRIES = 100;

export class FleetErrorRingBuffer {
  private readonly maxEntries: number;
  private readonly buffers = new Map<string, RingErrorEntry[]>();

  constructor(maxEntries: number = DEFAULT_MAX_ENTRIES) {
    this.maxEntries = maxEntries;
  }

  record(simId: string, rawMessage: string, nowMs: number = Date.now()): RingErrorEntry {
    const message = rawMessage.trim() || 'Unknown error';
    let list = this.buffers.get(simId);
    if (!list) {
      list = [];
      this.buffers.set(simId, list);
    }

    const existing = list.find((e) => e.message === message);
    if (existing) {
      existing.count += 1;
      existing.lastSeenAt = nowMs;
      return existing;
    }

    const entry: RingErrorEntry = {
      message,
      count: 1,
      firstSeenAt: nowMs,
      lastSeenAt: nowMs,
    };
    list.push(entry);
    if (list.length > this.maxEntries) {
      list.shift();
    }
    return entry;
  }

  getErrors(simId: string): RingErrorEntry[] {
    return [...(this.buffers.get(simId) ?? [])];
  }

  formatForTui(simId: string): string[] {
    return this.getErrors(simId).map((e) => (e.count > 1 ? `[x${e.count}] ${e.message}` : e.message));
  }

  clear(simId: string): void {
    this.buffers.delete(simId);
  }
}

export const fleetErrorRing = new FleetErrorRingBuffer();
