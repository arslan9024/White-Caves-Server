import { describe, expect, it } from 'vitest';
import { INTRA_BATCH_JITTER_MS, SECONDARY_BATCH_SIZE } from '../services/whatsapp/fleetBoot.constants.js';
import { filterOrphanedSessionDirs } from '../services/whatsapp/fleetBootLock.fp.js';
import {
  chunkSecondaryBatches,
  computeJitterMs,
  partitionMasterAndSecondary,
  sortSecondaryByPriority,
} from '../services/whatsapp/fleetBootPlanner.fp.js';

describe('fleetBootPlanner.fp & fleetBootLock.fp', () => {
  it('partitions master and sorts 9 secondary SIMs by priority tier', () => {
    const sims = [
      { simId: 'sim-10-hunter', role: 'HUNTER' },
      { simId: 'sim-03-agent', role: 'AGENT' },
      { simId: 'session-master', role: 'MASTER', isPrimaryMaster: true },
      { simId: 'sim-02-closer', phoneNumber: '+971563616136', role: 'CLOSER' },
      { simId: 'sim-04-agent', role: 'EMPLOYEE' },
      { simId: 'sim-05-hunter', role: 'HUNTER' },
      { simId: 'sim-06-hunter', role: 'HUNTER' },
      { simId: 'sim-07-hunter', role: 'HUNTER' },
      { simId: 'sim-08-hunter', role: 'HUNTER' },
      { simId: 'sim-09-hunter', role: 'HUNTER' },
    ];

    const { master, secondary } = partitionMasterAndSecondary(sims);
    expect(master?.simId).toBe('session-master');
    expect(secondary).toHaveLength(9);

    const sorted = sortSecondaryByPriority(secondary);
    expect(sorted[0].simId).toBe('sim-02-closer');
    expect(sorted[1].role).toBe('AGENT');
    expect(sorted[2].role).toBe('EMPLOYEE');

    const waves = chunkSecondaryBatches(sorted, SECONDARY_BATCH_SIZE);
    expect(waves.map((w) => w.length)).toEqual([3, 3, 3]);
  });

  it('computes bounded intra-batch jitter', () => {
    for (let i = 0; i < 10; i++) {
      const jitter = computeJitterMs(i, INTRA_BATCH_JITTER_MS.min, INTRA_BATCH_JITTER_MS.max);
      expect(jitter).toBeGreaterThanOrEqual(INTRA_BATCH_JITTER_MS.min);
      expect(jitter).toBeLessThanOrEqual(INTRA_BATCH_JITTER_MS.max);
    }
  });

  it('filters orphaned session-session-* and .tmp directories', () => {
    const result = filterOrphanedSessionDirs([
      'session-971505760056',
      'session-session-master',
      'session-session-971505760056',
      'restore.tmp',
    ]);
    expect(result).toEqual([
      'session-session-master',
      'session-session-971505760056',
      'restore.tmp',
    ]);
  });
});
