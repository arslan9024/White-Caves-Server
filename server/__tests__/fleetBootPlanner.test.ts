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
      { phoneDigits: '971501112210', role: 'HUNTER' },
      { phoneDigits: '971501112203', role: 'AGENT' },
      { phoneDigits: '971505760056', role: 'MASTER', isPrimaryMaster: true },
      { phoneDigits: '971563616136', phoneNumber: '+971563616136', role: 'CLOSER' },
      { phoneDigits: '971501112204', role: 'EMPLOYEE' },
      { phoneDigits: '971501112205', role: 'HUNTER' },
      { phoneDigits: '971501112206', role: 'HUNTER' },
      { phoneDigits: '971501112207', role: 'HUNTER' },
      { phoneDigits: '971501112208', role: 'HUNTER' },
      { phoneDigits: '971501112209', role: 'HUNTER' },
    ];

    const { master, secondary } = partitionMasterAndSecondary(sims);
    expect(master?.phoneDigits).toBe('971505760056');
    expect(secondary).toHaveLength(9);

    const sorted = sortSecondaryByPriority(secondary);
    expect(sorted[0].phoneDigits).toBe('971563616136');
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
