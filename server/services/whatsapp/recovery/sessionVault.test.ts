import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateSessionId,
  maskSessionId,
  buildVaultPaths,
  verifyChecksum,
  computeNextRecoveryTier,
} from './sessionVault.fp.js';
import { SessionVaultService } from './sessionVault.service.js';
import { FLEET_MASTER_DISK_SESSION_ID } from '../fleet.constants.js';

describe('sessionVault.fp', () => {
  it('validates canonical sessionId and rejects path traversal', () => {
    expect(validateSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe(true);
    expect(validateSessionId('session-971505110636')).toBe(true);
    expect(validateSessionId('../etc/passwd')).toBe(false);
    expect(validateSessionId('session-abc')).toBe(false);
  });

  it('masks phone digits in sessionId per AEG-043-P', () => {
    expect(maskSessionId(FLEET_MASTER_DISK_SESSION_ID)).toBe('session-97150***0056');
    expect(maskSessionId('session-971505110636')).toBe('session-97150***0636');
  });

  it('builds vault paths safely', () => {
    const paths = buildVaultPaths('/vault', '/quarantine', FLEET_MASTER_DISK_SESSION_ID);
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

  it('sweeps stale .tmp files and prunes old quarantine folders', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-test-'));
    const vaultRoot = path.join(tmpRoot, 'vault');
    const quarantineRoot = path.join(tmpRoot, 'quarantine');
    const sessionVaultDir = path.join(vaultRoot, 'session-971505110636');
    fs.mkdirSync(sessionVaultDir, { recursive: true });
    fs.writeFileSync(path.join(sessionVaultDir, 'latest.tar.gz.tmp'), 'stale');
    fs.writeFileSync(path.join(sessionVaultDir, 'latest.tar.gz'), 'keep');

    const oldQ = path.join(quarantineRoot, 'old-session');
    fs.mkdirSync(oldQ, { recursive: true });
    const oldTime = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
    fs.utimesSync(oldQ, oldTime, oldTime);

    const svc = new SessionVaultService(vaultRoot, quarantineRoot);
    expect(svc.sweepStaleTmpFiles()).toBe(1);
    expect(fs.existsSync(path.join(sessionVaultDir, 'latest.tar.gz'))).toBe(true);
    expect(svc.pruneQuarantine(14)).toBe(1);
    expect(fs.existsSync(oldQ)).toBe(false);

    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('rejects invalid sessionId in createSnapshot', async () => {
    const svc = new SessionVaultService();
    await expect(svc.createSnapshot('../bad', '/tmp')).rejects.toThrow('Invalid sessionId');
  });
});
