import fs from 'node:fs/promises';
import path from 'node:path';

export const SCOPED_CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
] as const;

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EBUSY']);
const DEFAULT_RETRY_DELAYS_MS = [150, 350, 750] as const;

export interface LockCleanupResult {
  ok: boolean;
  status: 'CLEANED' | 'ACTIVE_PID_BLOCKED' | 'SKIPPED_IN_FLIGHT' | 'ERROR';
  removedFiles: string[];
  error?: string;
}

export interface LockGuardDeps {
  isPidAlive?: (pid: number) => boolean;
  readLockPid?: (sessionDir: string) => Promise<number | null>;
  sleep?: (ms: number) => Promise<void>;
}

const inFlightInitMutex = new Map<string, Promise<unknown>>();

export function defaultIsPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Prevents concurrent initialize() calls on the same phoneDigits via an in-flight mutex map.
 */
export async function withSimInitMutex<T>(
  phoneDigits: string,
  task: () => Promise<T>,
): Promise<{ ok: boolean; status: 'EXECUTED' | 'CONCURRENT_LOCKED'; data?: T }> {
  if (inFlightInitMutex.has(phoneDigits)) {
    return { ok: false, status: 'CONCURRENT_LOCKED' };
  }

  const promise = task().finally(() => {
    inFlightInitMutex.delete(phoneDigits);
  });
  inFlightInitMutex.set(phoneDigits, promise);
  const data = await promise;
  return { ok: true, status: 'EXECUTED', data };
}

async function unlinkWithRetry(
  filePath: string,
  sleep: (ms: number) => Promise<void>,
): Promise<'REMOVED' | 'MISSING'> {
  for (let i = 0; i <= DEFAULT_RETRY_DELAYS_MS.length; i++) {
    try {
      await fs.unlink(filePath);
      return 'REMOVED';
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return 'MISSING';
      if (code && RETRYABLE_FS_CODES.has(code) && i < DEFAULT_RETRY_DELAYS_MS.length) {
        await sleep(DEFAULT_RETRY_DELAYS_MS[i]);
        continue;
      }
      throw err;
    }
  }
  return 'MISSING';
}

/**
 * Safely removes only scoped SingletonLock/Cookie/Socket inside target `session-<phoneDigits>` directory.
 */
export async function clearScopedLocalAuthLocks(
  authRootDir: string,
  phoneDigits: string,
  deps: LockGuardDeps = {},
): Promise<LockCleanupResult> {
  const folder = phoneDigits.startsWith('session-') ? phoneDigits : `session-${phoneDigits}`;
  const sessionDir = path.join(authRootDir, folder);
  const isPidAlive = deps.isPidAlive ?? defaultIsPidAlive;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));

  if (deps.readLockPid) {
    const pid = await deps.readLockPid(sessionDir);
    if (pid !== null && isPidAlive(pid)) {
      return {
        ok: false,
        status: 'ACTIVE_PID_BLOCKED',
        removedFiles: [],
        error: `Active Chromium PID ${pid} still holds lock for ${phoneDigits}`,
      };
    }
  }

  const removedFiles: string[] = [];
  try {
    for (const fileName of SCOPED_CHROMIUM_LOCK_FILES) {
      const target = path.join(sessionDir, fileName);
      const outcome = await unlinkWithRetry(target, sleep);
      if (outcome === 'REMOVED') {
        removedFiles.push(fileName);
      }
    }
    return { ok: true, status: 'CLEANED', removedFiles };
  } catch (err) {
    return {
      ok: false,
      status: 'ERROR',
      removedFiles,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
