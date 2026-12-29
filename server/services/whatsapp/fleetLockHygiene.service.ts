/**
 * fleetLockHygiene.service.ts — Stateful OS process & Windows EPERM/EBUSY lockfile cleanup
 * for WhatsApp Web Chromium sessions.
 * AEG-042 (<320 lines) | AEG-046 (OOP/FP)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeLockRetryBackoffMs,
  filterScopedChromiumPids,
  type ChromeProcessEntry,
} from './fleetLockHygieneIo.service.js';

const CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'LOCK',
] as const;

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Synchronous bounded wait for lock release
  }
}

export class FleetLockHygieneService {
  public listChromeProcesses(): ChromeProcessEntry[] {
    if (process.platform !== 'win32') return [];
    try {
      const raw = execFileSync(
        'powershell',
        ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='chrome-headless-shell.exe'\" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress"],
        { encoding: 'utf8', timeout: 5_000 }
      ).trim();
      if (!raw) return [];
      const parsed = JSON.parse(raw) as
        | { ProcessId?: number; CommandLine?: string }
        | Array<{ ProcessId?: number; CommandLine?: string }>;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list
        .filter(item => typeof item.ProcessId === 'number' && typeof item.CommandLine === 'string')
        .map(item => ({ pid: item.ProcessId as number, commandLine: item.CommandLine as string }));
    } catch {
      return [];
    }
  }

  public terminateScopedChromium(phoneDigits?: string): number[] {
    const pids = filterScopedChromiumPids(this.listChromeProcesses(), phoneDigits);
    const killed: number[] = [];
    for (const pid of pids) {
      try {
        if (process.platform === 'win32') {
          execFileSync('taskkill', ['/F', '/PID', String(pid)], { stdio: 'ignore', timeout: 3_000 });
        } else {
          process.kill(pid, 'SIGKILL');
        }
        killed.push(pid);
      } catch {
        // Process may have already exited
      }
    }
    return killed;
  }

  public purgeLocksWithRetry(
    sessionDir: string,
    phoneDigits?: string,
    maxRetries: number = 4
  ): { removed: string[]; errors: string[] } {
    const removed: string[] = [];
    const errors: string[] = [];
    if (!sessionDir || !fs.existsSync(sessionDir)) return { removed, errors };

    for (const filename of CHROMIUM_LOCK_FILES) {
      const lockPath = path.join(sessionDir, filename);
      if (!fs.existsSync(lockPath)) continue;

      let deleted = false;
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          fs.rmSync(lockPath, { force: true });
          removed.push(lockPath);
          deleted = true;
          break;
        } catch (err) {
          const code = (err as NodeJS.ErrnoException)?.code ?? '';
          if (code === 'EPERM' || code === 'EBUSY') {
            this.terminateScopedChromium(phoneDigits);
            sleepSync(computeLockRetryBackoffMs(attempt));
            continue;
          }
          errors.push(`${filename}: ${err instanceof Error ? err.message : String(err)}`);
          break;
        }
      }
      if (!deleted && fs.existsSync(lockPath)) {
        errors.push(`${filename}: locked after ${maxRetries} attempts`);
      }
    }
    return { removed, errors };
  }
}

export const fleetLockHygieneService = new FleetLockHygieneService();
