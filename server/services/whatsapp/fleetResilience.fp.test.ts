import { describe, it, expect } from 'vitest';
import {
  buildStaggeredBootSchedule,
  computeProbationQuota,
  selectBestVaultSnapshot,
  type VaultMeta,
} from './fleetResilience.fp';

describe('fleetResilience.fp', () => {
  it('enforces PROBATION_2X_STRICT for 72h after pairing', () => {
    const pairedAt = '2026-12-14T10:00:00.000Z';
    const during = computeProbationQuota(pairedAt, Date.parse('2026-12-15T10:00:00.000Z'));
    expect(during.isProbation).toBe(true);
    expect(during.mode).toBe('PROBATION_2X_STRICT');
    expect(during.delayMultiplier).toBe(2);
    expect(during.dailyOutboundCap).toBe(25);

    const after = computeProbationQuota(pairedAt, Date.parse('2026-12-18T10:00:00.000Z'));
    expect(after.isProbation).toBe(false);
    expect(after.mode).toBe('STANDARD');
    expect(after.delayMultiplier).toBe(1);
  });

  it('falls back to gen-2 when gen-1 checksum is corrupted', () => {
    const snapshots: VaultMeta[] = [
      {
        generation: 1,
        archivePath: '.wwebjs_vault/sim1/gen-1',
        checksum: 'bad',
        expectedChecksum: 'good1',
        sizeBytes: 1024,
        createdAtIso: '2026-12-14T10:00:00.000Z',
      },
      {
        generation: 2,
        archivePath: '.wwebjs_vault/sim1/gen-2',
        checksum: 'good2',
        expectedChecksum: 'good2',
        sizeBytes: 1024,
        createdAtIso: '2026-12-14T04:00:00.000Z',
      },
    ];
    expect(selectBestVaultSnapshot(snapshots)?.generation).toBe(2);
  });

  it('builds deterministic 12-second staggered boot schedule', () => {
    const schedule = buildStaggeredBootSchedule(['sim-1', 'sim-2', 'sim-3']);
    expect(schedule).toEqual([
      { simId: 'sim-1', delayMs: 0 },
      { simId: 'sim-2', delayMs: 12000 },
      { simId: 'sim-3', delayMs: 24000 },
    ]);
  });
});
