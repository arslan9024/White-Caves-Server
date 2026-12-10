import { describe, it, expect } from 'vitest';
import { FleetErrorRingBuffer } from './fleetErrorRingBuffer.js';

describe('FleetErrorRingBuffer (Point 76)', () => {
  it('deduplicates repeated errors and formats [xN] counts for TUI', () => {
    const ring = new FleetErrorRingBuffer(100);
    for (let i = 0; i < 14; i++) {
      ring.record('sim-master', 'Evaluation failed', 1000 + i);
    }
    ring.record('sim-master', 'Protocol error', 2000);

    expect(ring.formatForTui('sim-master')).toEqual([
      '[x14] Evaluation failed',
      'Protocol error',
    ]);
  });

  it('evicts oldest unique error when exceeding maxEntries', () => {
    const ring = new FleetErrorRingBuffer(2);
    ring.record('sim-1', 'err-1', 1);
    ring.record('sim-1', 'err-2', 2);
    ring.record('sim-1', 'err-3', 3);

    expect(ring.getErrors('sim-1').map((e) => e.message)).toEqual(['err-2', 'err-3']);
  });
});
