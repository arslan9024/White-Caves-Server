/**
 * fleetChromiumHygiene.service.ts — Scoped Chromium lock & orphaned PID cleanup.
 * Targets strictly `.wwebjs_auth/session-<phoneDigits>` without touching sibling SIMs.
 * AEG-042 (<350 lines) | AEG-046 (pure FP/IO helper)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const LOCK_FILES = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'lockfile',
  'DevToolsActivePort',
] as const;
const RETRY_DELAYS_MS = [120, 250, 500] as const;

export interface HygieneCleanupResult {
  phoneDigits: string;
  killedPids: number[];
  removedLocks: string[];
  errors: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveSimSessionDir(authRoot: string, phoneDigitsOrSession: string): string {
  const folderName = phoneDigitsOrSession.startsWith('session-')
    ? phoneDigitsOrSession
    : `session-${phoneDigitsOrSession}`;
  return path.join(authRoot, folderName);
}

export async function findOrphanedSimPids(sessionDir: string): Promise<number[]> {
  const normalized = path.normalize(sessionDir).toLowerCase();
  const folderName = path.basename(sessionDir).toLowerCase();
  try {
    if (process.platform === 'win32') {
      const psCmd = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='chromium.exe' OR Name='chrome-headless-shell.exe'" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd]);
      const raw = stdout.trim();
      if (!raw) return [];
      const parsed = JSON.parse(raw) as
        | { ProcessId?: number; CommandLine?: string }
        | Array<{ ProcessId?: number; CommandLine?: string }>;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const pids: number[] = [];
      for (const proc of list) {
        const cmd = (proc.CommandLine ?? '').toLowerCase();
        if (!cmd.includes(normalized) && !cmd.includes(folderName)) continue;
        const pid = Number(proc.ProcessId);
        if (Number.isInteger(pid) && pid > 0) pids.push(pid);
      }
      return pids;
    }

    const { stdout } = await execFileAsync('pgrep', ['-f', sessionDir]);
    return stdout
      .split(/\r?\n/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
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

export async function cleanSessionLockFiles(
  sessionDir: string,
): Promise<{ removedLocks: string[]; errors: string[] }> {
  const removedLocks: string[] = [];
  const errors: string[] = [];
  for (const lockName of LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockName);
    try {
      const removed = await removeLockWithBackoff(lockPath);
      if (removed) removedLocks.push(lockName);
    } catch (err: unknown) {
      errors.push(`unlink(${lockName}): ${(err as Error).message}`);
    }
  }
  return { removedLocks, errors };
}

async function killPid(pid: number): Promise<void> {
  if (process.platform === 'win32') {
    await execFileAsync('taskkill', ['/F', '/PID', String(pid)]);
    return;
  }
  process.kill(pid, 'SIGKILL');
}

export async function cleanupSimChromiumHygiene(
  phoneDigits: string,
  authRoot = path.resolve(process.cwd(), '.wwebjs_auth'),
): Promise<HygieneCleanupResult> {
  const sessionDir = resolveSimSessionDir(authRoot, phoneDigits);
  const killedPids: number[] = [];
  const errors: string[] = [];

  const pids = await findOrphanedSimPids(sessionDir);
  for (const pid of pids) {
    try {
      await killPid(pid);
      killedPids.push(pid);
    } catch (err: unknown) {
      errors.push(`kill(${pid}): ${(err as Error).message}`);
    }
  }

  const lockRes = await cleanSessionLockFiles(sessionDir);
  errors.push(...lockRes.errors);

  return { phoneDigits, killedPids, removedLocks: lockRes.removedLocks, errors };
}
