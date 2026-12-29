import { describe, it, expect } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import { FleetErrorRingBuffer } from './fleetErrorRingBuffer.js';

describe('FleetErrorRingBuffer (Point 76)', () => {
  it('deduplicates repeated errors and formats [xN] counts for TUI', () => {
    const ring = new FleetErrorRingBuffer(100);
    for (let i = 0; i < 14; i++) {
      ring.record(FLEET_MASTER_PHONE_DIGITS, 'Evaluation failed', 1000 + i);
    }
    ring.record(FLEET_MASTER_PHONE_DIGITS, 'Protocol error', 2000);

    expect(ring.formatForTui(FLEET_MASTER_PHONE_DIGITS)).toEqual([
      '[x14] Evaluation failed',
      'Protocol error',
    ]);
  });

  it('evicts oldest unique error when exceeding maxEntries', () => {
    const ring = new FleetErrorRingBuffer(2);
    ring.record('971505110636', 'err-1', 1);
    ring.record('971505110636', 'err-2', 2);
    ring.record('971505110636', 'err-3', 3);

    expect(ring.getErrors('971505110636').map((e) => e.message)).toEqual(['err-2', 'err-3']);
  });
});
