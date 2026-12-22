import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanScopedSessionLocks } from './chromiumLockHygiene.service.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('chromiumLockHygiene.service', () => {
  it('removes stale lockfiles, LevelDB LOCKs, and trims transient caches when PID is dead', async () => {
    const authRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wc-lock-'));
    tempDirs.push(authRoot);

    const sessionDir = path.join(authRoot, 'session-971501234567');
    const levelDbDir = path.join(sessionDir, 'Default', 'Local Storage', 'leveldb');
    const cacheDir = path.join(sessionDir, 'Default', 'Crashpad');
    await fs.mkdir(levelDbDir, { recursive: true });
    await fs.mkdir(cacheDir, { recursive: true });

    await fs.writeFile(path.join(sessionDir, 'SingletonLock'), '999999', 'utf8');
    await fs.writeFile(path.join(sessionDir, 'DevToolsActivePort'), '9222', 'utf8');
    await fs.writeFile(path.join(levelDbDir, 'LOCK'), '', 'utf8');
    await fs.writeFile(path.join(cacheDir, 'dump.dmp'), 'x', 'utf8');

    const res = await cleanScopedSessionLocks(authRoot, '971501234567', {
      trimCaches: true,
      pidAliveCheck: () => false,
    });

    expect(res.skippedActivePid).toBeNull();
    expect(res.removedLocks).toContain('SingletonLock');
    expect(res.removedLocks).toContain('DevToolsActivePort');
    expect(res.removedLocks.some((l) => l.endsWith('LOCK'))).toBe(true);
    expect(res.trimmedCaches).toContain('Crashpad');
    expect(res.errors).toEqual([]);
  });

  it('skips cleanup when scoped SingletonLock PID is still alive', async () => {
    const authRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wc-lock-alive-'));
    tempDirs.push(authRoot);

    const sessionDir = path.join(authRoot, 'session-971501234568');
    await fs.mkdir(sessionDir, { recursive: true });
    await fs.writeFile(path.join(sessionDir, 'SingletonLock'), '4242', 'utf8');

    const res = await cleanScopedSessionLocks(authRoot, '971501234568', {
      pidAliveCheck: (pid) => pid === 4242,
    });

    expect(res.skippedActivePid).toBe(4242);
    expect(res.removedLocks).toEqual([]);
  });
});
