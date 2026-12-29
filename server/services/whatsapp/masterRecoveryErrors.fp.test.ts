import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanStaleChromiumLocks } from './fleetLockHygieneIo.service.js';
import { classifyMasterRecoveryError } from './masterRecoveryErrors.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('fleetLockHygiene.fp & masterRecoveryErrors.fp', () => {
  it('cleans stale Chromium lockfiles in both root session dir and nested Default/ profile dir', () => {
    const authDir = createTempDir('wa-lock-hygiene-');
    const phoneDigits = FLEET_MASTER_PHONE_DIGITS;
    const sessionDir = path.join(authDir, `session-${phoneDigits}`);
    const defaultDir = path.join(sessionDir, 'Default');
    fs.mkdirSync(defaultDir, { recursive: true });

    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), '1');
    fs.writeFileSync(path.join(sessionDir, 'DevToolsActivePort'), '9222');
    fs.writeFileSync(path.join(defaultDir, 'SingletonCookie'), '2');
    fs.writeFileSync(path.join(defaultDir, 'LOCK'), '3');

    const result = cleanStaleChromiumLocks(authDir, phoneDigits);
    expect(result.maskedPhone).toBe('***0056');
    expect(result.errors).toEqual([]);
    expect(result.removed).toContain('SingletonLock');
    expect(result.removed).toContain('DevToolsActivePort');
    expect(result.removed).toContain('Default/SingletonCookie');
    expect(result.removed).toContain('Default/LOCK');
  });

  it('maps recovery failures into structured masked JSON errors', () => {
    const authErr = classifyMasterRecoveryError(new Error('auth_failure: session revoked'), FLEET_MASTER_PHONE_DIGITS);
    expect(authErr).toEqual({
      ok: false,
      code: 'AUTH_FAILURE',
      message: 'Session revoked by WhatsApp for ***0056',
      phoneDigits: '***0056',
      httpStatus: 409,
    });

    const lockErr = classifyMasterRecoveryError(new Error('EBUSY: SingletonLock'), FLEET_MASTER_PHONE_DIGITS);
    expect(lockErr.code).toBe('LOCKED_PROFILE');
    expect(lockErr.httpStatus).toBe(409);

    const timeoutErr = classifyMasterRecoveryError(new Error('Master recovery timeout after 45000ms'), FLEET_MASTER_PHONE_DIGITS);
    expect(timeoutErr.code).toBe('TIMEOUT');
    expect(timeoutErr.httpStatus).toBe(504);
  });
});
