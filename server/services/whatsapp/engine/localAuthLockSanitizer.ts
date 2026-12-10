/**
 * localAuthLockSanitizer.ts — Delete stale Chromium singleton lock files
 * before Puppeteer launch to prevent "profile in use" errors.
 *
 * Targets: SingletonLock, SingletonCookie, SingletonSocket
 */

import fs from 'fs';
import path from 'path';

const LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'lockfile',
  'DevToolsActivePort',
  path.join('Default', 'LOCK'),
] as const;

interface SanitizeResult {
  file: string;
  existed: boolean;
  deleted: boolean;
  error?: string;
}

/**
 * Remove stale Chromium singleton lock files from a session directory.
 *
 * Call this **before** `client.initialize()` in whatsapp-web.js to avoid the
 * "profile directory already in use" error after a crash.
 *
 * @param sessionDir  Absolute path to the Chromium user-data directory
 *                    (e.g. `.linda-sessions/session-nina`).
 * @returns Per-file results showing what was found and removed.
 */
export function sanitizeSessionLocks(sessionDir: string): SanitizeResult[] {
  const results: SanitizeResult[] = [];

  for (const lockFile of LOCK_FILES) {
    const fullPath = path.join(sessionDir, lockFile);
    const result: SanitizeResult = { file: lockFile, existed: false, deleted: false };

    try {
      const stat = fs.lstatSync(fullPath);
      result.existed = true;

      // On Windows SingletonLock is a regular file; on Linux it is a symlink
      if (stat.isSymbolicLink() || stat.isFile()) {
        fs.unlinkSync(fullPath);
        result.deleted = true;
      }
    } catch (err: any) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        // File does not exist — expected after a clean shutdown
      } else {
        result.error = err instanceof Error ? err.message : String(err);
      }
    }

    results.push(result);
  }

  return results;
}

const WRITER_LOCK_FILE = '.linda-writer.pid';

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: any) {
    return err?.code === 'EPERM';
  }
}

/**
 * Acquire an exclusive single-writer PID lock for a `session-*` directory.
 * Prevents two processes from opening the same LocalAuth directory simultaneously.
 */
export function acquireSessionWriterLock(sessionDir: string): { lockPath: string; pid: number } {
  fs.mkdirSync(sessionDir, { recursive: true });
  const lockPath = path.join(sessionDir, WRITER_LOCK_FILE);

  if (fs.existsSync(lockPath)) {
    try {
      const raw = fs.readFileSync(lockPath, 'utf8');
      const parsed = JSON.parse(raw) as { pid?: number };
      if (parsed.pid && parsed.pid !== process.pid && isPidAlive(parsed.pid)) {
        throw new Error(
          `[SessionWriterLock] Session directory ${sessionDir} is already locked by active PID ${parsed.pid}`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('[SessionWriterLock]')) {
        throw err;
      }
      // Corrupt or unreadable lockfile from crashed process — safe to overwrite
    }
  }

  fs.writeFileSync(
    lockPath,
    JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }),
    'utf8'
  );
  return { lockPath, pid: process.pid };
}

/**
 * Release the single-writer PID lock if owned by the current process.
 */
export function releaseSessionWriterLock(sessionDir: string): boolean {
  const lockPath = path.join(sessionDir, WRITER_LOCK_FILE);
  if (!fs.existsSync(lockPath)) return false;

  try {
    const raw = fs.readFileSync(lockPath, 'utf8');
    const parsed = JSON.parse(raw) as { pid?: number };
    if (parsed.pid && parsed.pid !== process.pid) {
      return false;
    }
    fs.unlinkSync(lockPath);
    return true;
  } catch {
    return false;
  }
}
