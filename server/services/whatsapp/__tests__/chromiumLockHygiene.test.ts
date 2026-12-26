import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildSessionLockPaths,
  CHROMIUM_LOCK_FILES,
  cleanScopedSessionLocks,
} from '../chromiumLockHygiene.service.js';
import { normalizeSessionId } from '../sessionIdCodec.fp.js';
import { FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

describe('chromiumLockHygiene.service', () => {
  const tempRoots: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempRoots.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
    );
  });

  it('builds scoped lock paths for canonical session IDs', () => {
    const root = path.join('/tmp', '.wwebjs_auth');
    const canonicalMaster = normalizeSessionId(FLEET_MASTER_SESSION_ID);
    const paths = buildSessionLockPaths(root, FLEET_MASTER_SESSION_ID);
    expect(paths).toHaveLength(CHROMIUM_LOCK_FILES.length);
    expect(paths[0]).toBe(path.join(root, canonicalMaster, 'SingletonLock'));
  });

  it('removes stale Chromium lockfiles in target session dir without touching other files', async () => {
    const authRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wwebjs-lock-test-'));
    tempRoots.push(authRoot);

    const masterDir = path.join(authRoot, normalizeSessionId(FLEET_MASTER_SESSION_ID));
    const otherDir = path.join(authRoot, 'session-971589969886');
    await fs.mkdir(masterDir, { recursive: true });
    await fs.mkdir(otherDir, { recursive: true });

    await fs.writeFile(path.join(masterDir, 'SingletonLock'), '12345');
    await fs.writeFile(path.join(masterDir, 'SingletonCookie'), 'cookie');
    await fs.writeFile(path.join(masterDir, 'SingletonSocket'), 'sock');
    await fs.writeFile(path.join(masterDir, 'Preferences'), '{"keep":true}');
    await fs.writeFile(path.join(otherDir, 'SingletonLock'), '99999');

    const result = await cleanScopedSessionLocks(authRoot, FLEET_MASTER_SESSION_ID);

    expect(result.errors).toEqual([]);
    expect(result.removedLocks).toEqual(
      expect.arrayContaining(['SingletonLock', 'SingletonCookie', 'SingletonSocket'])
    );

    // Preferences in masterDir and SingletonLock in otherDir must remain untouched
    await expect(fs.access(path.join(masterDir, 'Preferences'))).resolves.toBeUndefined();
    await expect(fs.access(path.join(otherDir, 'SingletonLock'))).resolves.toBeUndefined();
  });
});
