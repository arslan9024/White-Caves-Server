import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { bootSessionWithAutoHeal } from './sessionBootGuard.service.js';

describe('sessionBootGuard.service', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-boot-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('cleans pre-boot locks and succeeds on first attempt', async () => {
    const lockPath = path.join(tmpDir, 'SingletonLock');
    fs.writeFileSync(lockPath, 'stale');
    const initFn = vi.fn().mockResolvedValue(undefined);

    const res = await bootSessionWithAutoHeal('session-971505110636', tmpDir, initFn);
    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(1);
    expect(res.healedLocks).toEqual([lockPath]);
    expect(initFn).toHaveBeenCalledTimes(1);
  });

  it('retries once on lock-related error and succeeds', async () => {
    const initFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('The browser is already running'))
      .mockResolvedValueOnce(undefined);

    const res = await bootSessionWithAutoHeal('session-971559156636', tmpDir, initFn);
    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(2);
    expect(initFn).toHaveBeenCalledTimes(2);
  });

  it('fails fast on non-lock error without retrying', async () => {
    const initFn = vi.fn().mockRejectedValueOnce(new Error('Invalid QR state'));

    const res = await bootSessionWithAutoHeal('session-971589969886', tmpDir, initFn);
    expect(res.ok).toBe(false);
    expect(res.attempts).toBe(1);
    expect(res.error).toContain('Invalid QR state');
    expect(initFn).toHaveBeenCalledTimes(1);
  });
});
