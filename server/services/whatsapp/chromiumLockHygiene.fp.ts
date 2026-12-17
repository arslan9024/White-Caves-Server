/**
 * chromiumLockHygiene.fp.ts — Pure path builders & scoped Chromium lockfile cleanup.
 * Cleans only stale lockfiles inside the target `.wwebjs_auth/<sessionId>` directory.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP / scoped IO)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { toSessionDir } from './sessionIdCodec.fp.js';

export const CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'lockfile',
  'DevToolsActivePort',
] as const;

export interface ScopedLockCleanupResult {
  sessionDir: string;
  removedLocks: string[];
  errors: string[];
}

export function buildSessionLockPaths(authRoot: string, sessionId: string): string[] {
  const sessionDir = toSessionDir(authRoot, sessionId);
  return CHROMIUM_LOCK_FILES.map((file) => path.join(sessionDir, file));
}

export async function cleanScopedSessionLocks(
  authRoot: string,
  sessionId: string,
): Promise<ScopedLockCleanupResult> {
  const sessionDir = toSessionDir(authRoot, sessionId);
  const removedLocks: string[] = [];
  const errors: string[] = [];

  for (const lockName of CHROMIUM_LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockName);
    try {
      await fs.unlink(lockPath);
      removedLocks.push(lockName);
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'ENOENT') {
        errors.push(`unlink(${lockName}): ${(err as Error).message}`);
      }
    }
  }

  return { sessionDir, removedLocks, errors };
}
