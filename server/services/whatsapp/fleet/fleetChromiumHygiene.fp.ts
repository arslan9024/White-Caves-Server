/**
 * fleetChromiumHygiene.fp.ts — Scoped Chromium lock & orphaned PID cleanup.
 * Targets strictly `.wwebjs_auth/session-<simId>` without touching sibling SIMs.
 * AEG-042 (<350 lines) | AEG-046 (pure FP/IO helper)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const LOCK_FILES = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'] as const;
const RETRY_DELAYS_MS = [120, 250, 500] as const;

export interface HygieneCleanupResult {
  simId: string;
  killedPids: number[];
  removedLocks: string[];
  errors: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function resolveSimSessionDir(authRoot: string, simId: string): string {
  const folderName = simId.startsWith('session-') ? simId : `session-${simId}`;
  return path.join(authRoot, folderName);
}

export async function findOrphanedSimPids(sessionDir: string): Promise<number[]> {
  const normalized = path.normalize(sessionDir).toLowerCase();
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('wmic', [
        'process',
        'where',
        "name='chrome.exe' or name='chromium.exe'",
        'get',
        'ProcessId,CommandLine',
        '/FORMAT:CSV',
      ]);
      const pids: number[] = [];
      for (const line of stdout.split(/\r?\n/)) {
        if (!line.toLowerCase().includes(normalized)) continue;
        const parts = line.trim().split(',');
        const pid = Number(parts[parts.length - 1]);
        if (Number.isInteger(pid) && pid > 0) pids.push(pid);
      }
      return pids;
    }

    const { stdout } = await execFileAsync('pgrep', ['-f', sessionDir]);
    return stdout
      .split(/\r?\n/)
      .map(s => Number(s.trim()))
      .filter(n => Number.isInteger(n) && n > 0);
  } catch {
    return [];
  }
}

async function removeLockWithBackoff(filePath: string): Promise<boolean> {
  for (let i = 0; i <= RETRY_DELAYS_MS.length; i += 1) {
    try {
      await fs.unlink(filePath);
      return true;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return false;
      if ((code === 'EPERM' || code === 'EBUSY') && i < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[i]);
        continue;
      }
      throw err;
    }
  }
  return false;
}

export async function cleanupSimChromiumHygiene(
  simId: string,
  authRoot = path.resolve(process.cwd(), '.wwebjs_auth'),
): Promise<HygieneCleanupResult> {
  const sessionDir = resolveSimSessionDir(authRoot, simId);
  const killedPids: number[] = [];
  const removedLocks: string[] = [];
  const errors: string[] = [];

  const pids = await findOrphanedSimPids(sessionDir);
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGKILL');
      killedPids.push(pid);
    } catch (err: unknown) {
      errors.push(`kill(${pid}): ${(err as Error).message}`);
    }
  }

  for (const lockName of LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockName);
    try {
      const removed = await removeLockWithBackoff(lockPath);
      if (removed) removedLocks.push(lockName);
    } catch (err: unknown) {
      errors.push(`unlink(${lockName}): ${(err as Error).message}`);
    }
  }

  return { simId, killedPids, removedLocks, errors };
}
