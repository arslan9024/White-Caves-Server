import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';
import {
  computeExponentialBackoffMs,
  computeStaggeredBootDelayMs,
  identifyStaleChromiumLocks,
  purgeStaleChromiumLocks,
  selectNewestValidBackupSnapshot,
  shouldAutoHealSim,
  sortFleetSimsMasterFirst,
  validateSessionDirIntegrity,
  validateLocalAuthIntegrity,
  normalizeTarExtractionRoot,
  maskPhoneNumber,
} from './sessionRecovery.service.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createValidSessionTree(sessionDir: string): void {
  fs.mkdirSync(path.join(sessionDir, 'Default', 'Local Storage'), { recursive: true });
  fs.mkdirSync(path.join(sessionDir, 'Default', 'IndexedDB'), { recursive: true });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('sessionRecovery.service', () => {
  it('identifies and purges stale Chromium lockfiles including LOCK', () => {
    const dir = createTempDir('wa-locks-');
    createValidSessionTree(dir);
    fs.writeFileSync(path.join(dir, 'SingletonLock'), '1234');
    fs.writeFileSync(path.join(dir, 'SingletonSocket'), 'sock');
    fs.writeFileSync(path.join(dir, 'SingletonCookie'), 'cookie');
    fs.writeFileSync(path.join(dir, 'LOCK'), 'lock');

    const found = identifyStaleChromiumLocks(dir);
    expect(found).toHaveLength(4);

    const purged = purgeStaleChromiumLocks(dir);
    expect(purged.removed).toHaveLength(4);
    expect(purged.errors).toHaveLength(0);
    expect(identifyStaleChromiumLocks(dir)).toHaveLength(0);
  });

  it('validates session directory integrity for Local Storage and IndexedDB', () => {
    const missingDir = path.join(os.tmpdir(), `nonexistent-${Date.now()}`);
    expect(validateSessionDirIntegrity(missingDir).valid).toBe(false);

    const partialDir = createTempDir('wa-partial-');
    fs.mkdirSync(path.join(partialDir, 'Default', 'Local Storage'), { recursive: true });
    const partialReport = validateSessionDirIntegrity(partialDir);
    expect(partialReport.valid).toBe(false);
    expect(partialReport.missingPaths).toContain(path.join('Default', 'IndexedDB'));

    const validDir = createTempDir('wa-valid-');
    createValidSessionTree(validDir);
    expect(validateSessionDirIntegrity(validDir).valid).toBe(true);
  });

  it('selects the newest valid backup snapshot from .wwebjs_auth_backups/<phoneDigits>/', () => {
    const backupsRoot = createTempDir('wa-backups-');
    const phoneDigits = '971500000001';
    const olderSnap = path.join(backupsRoot, phoneDigits, 'snap-older');
    const newerSnap = path.join(backupsRoot, phoneDigits, 'snap-newer');
    const corruptSnap = path.join(backupsRoot, phoneDigits, 'snap-corrupt');

    createValidSessionTree(olderSnap);
    createValidSessionTree(newerSnap);
    fs.mkdirSync(corruptSnap, { recursive: true });

    const nowSec = Date.now() / 1000;
    fs.utimesSync(olderSnap, nowSec - 120, nowSec - 120);
    fs.utimesSync(newerSnap, nowSec - 10, nowSec - 10);

    const selected = selectNewestValidBackupSnapshot(backupsRoot, phoneDigits);
    expect(selected).not.toBeNull();
    expect(selected?.name).toBe('snap-newer');
    expect(selected?.valid).toBe(true);
  });

  it('computes staggered boot delays at 12s intervals', () => {
    expect(computeStaggeredBootDelayMs(0)).toBe(0);
    expect(computeStaggeredBootDelayMs(1)).toBe(12_000);
    expect(computeStaggeredBootDelayMs(3)).toBe(36_000);
  });

  it('computes exponential backoff with bounded jitter', () => {
    const minJitter = computeExponentialBackoffMs(2, {
      baseMs: 5_000,
      maxMs: 300_000,
      jitterRatio: 0.2,
      randomFn: () => 0,
    });
    const maxJitter = computeExponentialBackoffMs(2, {
      baseMs: 5_000,
      maxMs: 300_000,
      jitterRatio: 0.2,
      randomFn: () => 1,
    });

    // attempt 2 => 5000 * 4 = 20000; +/- 20% => [16000, 24000]
    expect(minJitter).toBe(16_000);
    expect(maxJitter).toBe(24_000);
  });

  it('sorts fleet SIMs master-first so primary SIM runs at delayMs=0', () => {
    const ordered = sortFleetSimsMasterFirst([
      { phoneDigits: '971505110636', role: 'SERVANT' },
      { phoneDigits: FLEET_MASTER_PHONE_DIGITS, role: 'MASTER' },
      { phoneDigits: '971559156636', role: 'SERVANT' },
    ]);
    expect(ordered.map((s) => s.phoneDigits)).toEqual([
      FLEET_MASTER_PHONE_DIGITS,
      '971505110636',
      '971559156636',
    ]);
    expect(computeStaggeredBootDelayMs(0)).toBe(0);
  });

  it('shouldAutoHealSim respects UNDER_REVIEW, daily cap, and backoff cooldowns', () => {
    const now = 1_000_000;
    expect(shouldAutoHealSim({ phoneDigits: '971505110636', status: 'UNDER_REVIEW' }, now)).toEqual({
      shouldHeal: false,
      reason: 'UNDER_REVIEW',
    });
    expect(shouldAutoHealSim({ phoneDigits: '971505110636', status: 'READY' }, now)).toEqual({
      shouldHeal: false,
      reason: 'ALREADY_READY',
    });
    expect(
      shouldAutoHealSim({ phoneDigits: '971505110636', status: 'DISCONNECTED', dailyPairingCount: 5 }, now),
    ).toEqual({
      shouldHeal: false,
      reason: 'DAILY_PAIRING_CAP',
    });
    const cooldown = shouldAutoHealSim(
      { phoneDigits: '971505110636', status: 'DISCONNECTED', attemptCount: 1, lastAttemptMs: now - 1_000 },
      now,
    );
    expect(cooldown.shouldHeal).toBe(false);
    expect(cooldown.reason).toBe('COOLDOWN_ACTIVE');
    expect(
      shouldAutoHealSim(
        { phoneDigits: '971505110636', status: 'DISCONNECTED', attemptCount: 1, lastAttemptMs: now - 10_000 },
        now,
      ),
    ).toEqual({
      shouldHeal: true,
      reason: 'ELIGIBLE',
    });
  });

  it('validates local auth integrity and detects LOGGED_OUT markers', () => {
    const dir = createTempDir('wa-auth-');
    createValidSessionTree(dir);
    expect(validateLocalAuthIntegrity(dir).valid).toBe(false);
    fs.writeFileSync(path.join(dir, 'Default', 'Local Storage', '000003.log'), 'key');
    fs.writeFileSync(path.join(dir, 'Default', 'IndexedDB', '000001.ldb'), 'idb');
    expect(validateLocalAuthIntegrity(dir).valid).toBe(true);
    fs.writeFileSync(path.join(dir, 'LOGGED_OUT'), '1');
    const flagged = validateLocalAuthIntegrity(dir);
    expect(flagged.valid).toBe(false);
    expect(flagged.loggedOutMarker).toBe(true);
  });

  it('normalizes tar extraction root to canonicalAuthSessionId and masks phone numbers', () => {
    const authRoot = createTempDir('wa-tar-');
    const extracted = path.join(authRoot, FLEET_MASTER_SESSION_ID);
    createValidSessionTree(extracted);
    const res = normalizeTarExtractionRoot(authRoot, FLEET_MASTER_DISK_SESSION_ID, [FLEET_MASTER_SESSION_ID]);
    expect(res.aligned).toBe(true);
    expect(fs.existsSync(path.join(authRoot, FLEET_MASTER_DISK_SESSION_ID, 'Default'))).toBe(true);
    expect(maskPhoneNumber('+971505760056')).toBe('***0056');
  });
});
