import { describe, it, expect } from 'vitest';
import {
  validateSessionId,
  maskSessionId,
  buildVaultPaths,
  verifyChecksum,
  computeNextRecoveryTier,
} from './sessionVault.fp.js';

describe('sessionVault.fp', () => {
  it('validates canonical sessionId and rejects path traversal', () => {
    expect(validateSessionId('session-971505760056')).toBe(true);
    expect(validateSessionId('sim-1')).toBe(true);
    expect(validateSessionId('../etc/passwd')).toBe(false);
    expect(validateSessionId('session-abc')).toBe(false);
  });

  it('masks phone digits in sessionId per AEG-043-P', () => {
    expect(maskSessionId('session-971505760056')).toBe('session-97150***0056');
    expect(maskSessionId('sim-1')).toBe('sim-1');
  });

  it('builds vault paths safely', () => {
    const paths = buildVaultPaths('/vault', '/quarantine', 'session-971505760056');
    expect(paths.goldenTar).toContain('golden.tar.gz');
    expect(paths.latestTar).toContain('latest.tar.gz');
    expect(() => buildVaultPaths('/vault', '/quarantine', '../../bad')).toThrow();
  });

  it('verifies SHA-256 checksums case-insensitively', () => {
    expect(verifyChecksum('ABC123', 'abc123')).toBe(true);
    expect(verifyChecksum('ABC123', 'def456')).toBe(false);
    expect(verifyChecksum('', 'abc123')).toBe(false);
  });

  it('transitions recovery tiers and short-circuits on explicit logout', () => {
    expect(computeNextRecoveryTier('TIER_1_SOFT_RETRY', false)).toBe('TIER_2_RESTORE_LATEST');
    expect(computeNextRecoveryTier('TIER_2_RESTORE_LATEST', false)).toBe('TIER_3_RESTORE_GOLDEN');
    expect(computeNextRecoveryTier('TIER_3_RESTORE_GOLDEN', false)).toBe('QUARANTINED_NEEDS_QR');
    expect(computeNextRecoveryTier('TIER_1_SOFT_RETRY', true)).toBe('QUARANTINED_NEEDS_QR');
  });
});
