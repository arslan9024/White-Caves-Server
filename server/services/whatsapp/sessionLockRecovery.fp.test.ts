import { describe, it, expect } from 'vitest';
import path from 'node:path';
import {
  DEFAULT_LOCK_THRESHOLD_MS,
  isLockFileName,
  isStaleLock,
  scanSessionLocks,
  cleanStaleSessionLocks,
  type SessionLockFsAdapter,
} from './sessionLockRecovery.service';

function createMockFsAdapter(
  tree: Record<string, { isDir: boolean; mtimeMs?: number }>,
): { adapter: SessionLockFsAdapter; unlinked: string[] } {
  const unlinked: string[] = [];
  const normalize = (p: string) => path.normalize(p);

  const adapter: SessionLockFsAdapter = {
    existsSync: (targetPath) => normalize(targetPath) in tree,
    readdirSync: (dirPath) => {
      const normDir = normalize(dirPath);
      const prefix = normDir.endsWith(path.sep) ? normDir : `${normDir}${path.sep}`;
      const children = new Set<string>();
      for (const key of Object.keys(tree)) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          if (rest && !rest.includes(path.sep)) {
            children.add(rest);
          }
        }
      }
      return Array.from(children);
    },
    isDirectorySync: (targetPath) => Boolean(tree[normalize(targetPath)]?.isDir),
    statMtimeMsSync: (targetPath) => tree[normalize(targetPath)]?.mtimeMs ?? 0,
    unlinkSync: (targetPath) => {
      const norm = normalize(targetPath);
      unlinked.push(norm);
      delete tree[norm];
    },
  };

  return { adapter, unlinked };
}

describe('sessionLockRecovery.service', () => {
  it('recognizes Chromium lock file names', () => {
    expect(isLockFileName('SingletonLock')).toBe(true);
    expect(isLockFileName('SingletonCookie')).toBe(true);
    expect(isLockFileName('SingletonSocket')).toBe(true);
    expect(isLockFileName('lockfile')).toBe(true);
    expect(isLockFileName('Preferences')).toBe(false);
  });

  it('evaluates staleness against threshold', () => {
    const now = 1_000_000;
    expect(isStaleLock(now - DEFAULT_LOCK_THRESHOLD_MS, now, DEFAULT_LOCK_THRESHOLD_MS)).toBe(true);
    expect(isStaleLock(now - 60_000, now, DEFAULT_LOCK_THRESHOLD_MS)).toBe(false);
  });

  it('returns exists=false when sessions directory is missing', () => {
    const { adapter } = createMockFsAdapter({});
    const result = scanSessionLocks('/tmp/.linda-sessions', { fsAdapter: adapter });
    expect(result.exists).toBe(false);
    expect(result.locks).toHaveLength(0);
    expect(result.staleLocks).toHaveLength(0);
  });

  it('detects and cleans only stale Chromium locks in .linda-sessions/', () => {
    const now = 10_000_000;
    const threshold = 30 * 60 * 1000;
    const root = path.normalize('/tmp/.linda-sessions');
    const staleLock = path.join(root, 'account-1', 'SingletonLock');
    const staleLockfile = path.join(root, 'account-1', 'lockfile');
    const freshLock = path.join(root, 'account-2', 'SingletonLock');

    const { adapter, unlinked } = createMockFsAdapter({
      [root]: { isDir: true },
      [path.join(root, 'account-1')]: { isDir: true },
      [path.join(root, 'account-2')]: { isDir: true },
      [staleLock]: { isDir: false, mtimeMs: now - threshold - 5_000 },
      [staleLockfile]: { isDir: false, mtimeMs: now - threshold - 10_000 },
      [freshLock]: { isDir: false, mtimeMs: now - 10_000 },
    });

    const result = cleanStaleSessionLocks(root, {
      nowMs: now,
      thresholdMs: threshold,
      fsAdapter: adapter,
    });

    expect(result.exists).toBe(true);
    expect(result.staleLocks).toHaveLength(2);
    expect(result.activeLocks).toHaveLength(1);
    expect(result.removedPaths).toEqual([staleLock, staleLockfile]);
    expect(result.skippedPaths).toEqual([freshLock]);
    expect(unlinked).toEqual([staleLock, staleLockfile]);
  });

  it('supports dryRun without deleting stale locks', () => {
    const now = 10_000_000;
    const threshold = 60_000;
    const root = path.normalize('/tmp/.linda-sessions');
    const staleLock = path.join(root, 'account-1', 'SingletonLock');

    const { adapter, unlinked } = createMockFsAdapter({
      [root]: { isDir: true },
      [path.join(root, 'account-1')]: { isDir: true },
      [staleLock]: { isDir: false, mtimeMs: now - threshold - 1_000 },
    });

    const result = cleanStaleSessionLocks(root, {
      nowMs: now,
      thresholdMs: threshold,
      dryRun: true,
      fsAdapter: adapter,
    });

    expect(result.dryRun).toBe(true);
    expect(result.removedPaths).toHaveLength(0);
    expect(result.skippedPaths).toEqual([staleLock]);
    expect(unlinked).toHaveLength(0);
  });
});
