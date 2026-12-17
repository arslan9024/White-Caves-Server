/**
 * sessionLockHygiene.fp.ts
 * Pure FP + minimal FS helpers to detect and clear stale Chromium lock artifacts
 * (`SingletonLock`, `SingletonCookie`, `SingletonSocket`, `*.tmp`) in `.linda-sessions/`
 * after verifying no active orphan Chromium PID holds the lock.
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import { maskSessionIdForLog } from './masterSessionResolver.fp.js';

export const CHROMIUM_LOCK_ARTIFACTS = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
] as const;

export interface LockCleanupResult {
  sessionId: string;
  maskedId: string;
  removed: string[];
  skippedActivePid: boolean;
}

/**
 * Checks whether a numeric PID is currently alive in the OS process table.
 */
export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts a trailing PID from a Chromium SingletonLock symlink target (e.g. `hostname-12345`).
 */
export function extractPidFromLockTarget(target: string): number | null {
  const match = /-(\d+)$/.exec(target.trim());
  if (!match) return null;
  const pid = Number(match[1]);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

/**
 * Clears stale Chromium lock files and `*.tmp` artifacts for a canonical session directory
 * if no live Chromium PID holds the lock.
 */
export function cleanSessionLockArtifacts(
  sessionsBaseDir: string,
  canonicalSessionId: string
): LockCleanupResult {
  const sessionDir = path.join(sessionsBaseDir, canonicalSessionId);
  const maskedId = maskSessionIdForLog(canonicalSessionId);
  const removed: string[] = [];

  if (!fs.existsSync(sessionDir)) {
    return { sessionId: canonicalSessionId, maskedId, removed, skippedActivePid: false };
  }

  const singletonLockPath = path.join(sessionDir, 'SingletonLock');
  try {
    const stat = fs.lstatSync(singletonLockPath);
    if (stat.isSymbolicLink()) {
      const linkTarget = fs.readlinkSync(singletonLockPath);
      const pid = extractPidFromLockTarget(linkTarget);
      if (pid !== null && isPidAlive(pid)) {
        return { sessionId: canonicalSessionId, maskedId, removed, skippedActivePid: true };
      }
    }
  } catch {
    // SingletonLock absent or unreadable
  }

  for (const artifact of CHROMIUM_LOCK_ARTIFACTS) {
    const target = path.join(sessionDir, artifact);
    try {
      const stat = fs.lstatSync(target);
      if (stat.isSymbolicLink() || stat.isFile()) {
        fs.unlinkSync(target);
        removed.push(artifact);
      }
    } catch {
      // Ignore missing or concurrently removed lockfile
    }
  }

  try {
    const entries = fs.readdirSync(sessionDir);
    for (const entry of entries) {
      if (entry.endsWith('.tmp')) {
        const tmpPath = path.join(sessionDir, entry);
        try {
          fs.unlinkSync(tmpPath);
          removed.push(entry);
        } catch {
          // Ignore transient tmp removal error
        }
      }
    }
  } catch {
    // Ignore readdir errors
  }

  return { sessionId: canonicalSessionId, maskedId, removed, skippedActivePid: false };
}
