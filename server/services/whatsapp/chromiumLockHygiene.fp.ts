/**
 * chromiumLockHygiene.fp.ts — Pure FP Chromium lockfile & zombie process hygiene.
 * AEG-042 (<350 lines) | AEG-043-P (Masked logs) | AEG-046 (Pure FP)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createLogger } from '../../utils/logger.js';
import { maskSessionIdForLog } from './sessionIdCodec.fp.js';

const execFileAsync = promisify(execFile);
const log = createLogger('chromiumLockHygiene');

export const CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'DevToolsActivePort',
] as const;

const MAX_UNLINK_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 250;

export interface ChromiumLockCleanupResult {
  readonly ok: boolean;
  readonly sessionDir: string;
  readonly maskedSessionId: string;
  readonly removedLocks: readonly string[];
  readonly killedPids: readonly number[];
  readonly errors: readonly string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeSessionFolderName(sessionId: string): string {
  const trimmed = String(sessionId ?? '').trim();
  if (!trimmed) return 'session-master';
  return trimmed.startsWith('session-') ? trimmed : `session-${trimmed}`;
}

async function unlinkWithBackoff(targetPath: string): Promise<'removed' | 'missing' | string> {
  for (let attempt = 1; attempt <= MAX_UNLINK_ATTEMPTS; attempt += 1) {
    try {
      await fs.unlink(targetPath);
      return 'removed';
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return 'missing';
      if ((code === 'EPERM' || code === 'EBUSY') && attempt < MAX_UNLINK_ATTEMPTS) {
        await sleep(RETRY_BACKOFF_MS * attempt);
        continue;
      }
      return err instanceof Error ? err.message : String(err);
    }
  }
  return 'unlink_exhausted';
}

export async function killZombieChromeForSession(folderName: string): Promise<number[]> {
  const killed: number[] = [];
  if (process.platform === 'win32') {
    try {
      const psScript = [
        `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='chromium.exe'"`,
        `| Where-Object { $_.CommandLine -like '*${folderName.replace(/'/g, "''")}*' }`,
        `| ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }`,
      ].join(' ');
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psScript], {
        timeout: 5000,
      });
      for (const line of stdout.split(/\r?\n/)) {
        const pid = Number.parseInt(line.trim(), 10);
        if (Number.isFinite(pid) && pid > 0) killed.push(pid);
      }
    } catch {
      // Best-effort zombie reaper; ignore if no matching processes or WMI unavailable
    }
  } else {
    try {
      await execFileAsync('pkill', ['-f', `--user-data-dir=.*${folderName}`], { timeout: 3000 });
    } catch {
      // pkill exits 1 when no processes match
    }
  }
  return killed;
}

export async function cleanStaleChromiumLocks(
  authDir: string,
  sessionId: string,
): Promise<ChromiumLockCleanupResult> {
  const folderName = normalizeSessionFolderName(sessionId);
  const sessionDir = path.join(authDir, folderName);
  const maskedSessionId = maskSessionIdForLog(sessionId);

  const killedPids = await killZombieChromeForSession(folderName);
  const removedLocks: string[] = [];
  const errors: string[] = [];

  for (const lockFile of CHROMIUM_LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockFile);
    const outcome = await unlinkWithBackoff(lockPath);
    if (outcome === 'removed') {
      removedLocks.push(lockFile);
    } else if (outcome !== 'missing') {
      errors.push(`${lockFile}: ${outcome}`);
    }
  }

  if (removedLocks.length > 0 || killedPids.length > 0 || errors.length > 0) {
    log.info('Chromium lock hygiene completed', {
      sessionId: maskedSessionId,
      removedLocks,
      killedPids,
      errors,
    });
  }

  return {
    ok: errors.length === 0,
    sessionDir,
    maskedSessionId,
    removedLocks,
    killedPids,
    errors,
  };
}
