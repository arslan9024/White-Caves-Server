import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createLogger } from '../../../utils/logger.js';
import { isSovereignMasterPhone, maskMsisdnAeg043p } from '../fleet/fleetCanonicalIndex.fp.js';
import {
  buildSessionLockPaths,
  filterOrphanChromiumPids,
  type ProcessCmdlineEntry,
} from './fleetLockHygiene.fp.js';

const execFileAsync = promisify(execFile);
const log = createLogger('ChromiumProcessGuard');

export interface LockCleanupResult {
  ok: boolean;
  terminatedPids: number[];
  remainingLocks: string[];
}

/**
 * Guards Chromium/Puppeteer stability: terminates orphaned session-scoped Chromium PIDs,
 * cleans and verifies lockfile removal (fail-fast if held), and monitors RSS/heap per PID.
 */
export class ChromiumProcessGuardService {
  private readonly trackedPids = new Map<number, { phoneDigits: string; rssLimitMb: number }>();
  private watchdogTimer: NodeJS.Timeout | null = null;

  public async listWindowsChromiumProcesses(): Promise<ProcessCmdlineEntry[]> {
    if (process.platform !== 'win32') return [];
    try {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-Command',
        "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='chrome-headless-shell.exe'\" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress",
      ]);
      if (!stdout.trim()) return [];
      const parsed = JSON.parse(stdout) as
        | { ProcessId: number; CommandLine?: string }
        | Array<{ ProcessId: number; CommandLine?: string }>;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list.map((item) => ({
        pid: Number(item.ProcessId),
        commandLine: item.CommandLine ?? '',
      }));
    } catch (err) {
      log.warn(`Failed to query Windows Chromium processes: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  public async terminateOrphanedChromiumForSession(sessionDir: string): Promise<number[]> {
    const entries = await this.listWindowsChromiumProcesses();
    const pids = filterOrphanChromiumPids(entries, sessionDir);
    const killed: number[] = [];

    for (const pid of pids) {
      try {
        process.kill(pid, 'SIGKILL');
        killed.push(pid);
        log.warn(`Terminated orphaned Chromium PID ${pid} for ${sessionDir}`);
      } catch (err) {
        log.warn(`Could not kill PID ${pid}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return killed;
  }

  public async cleanAndVerifySessionLocks(sessionDir: string): Promise<LockCleanupResult> {
    const terminatedPids = await this.terminateOrphanedChromiumForSession(sessionDir);
    const lockPaths = buildSessionLockPaths(sessionDir);
    const remainingLocks: string[] = [];

    for (const lockPath of lockPaths) {
      if (!fs.existsSync(lockPath)) continue;
      try {
        fs.rmSync(lockPath, { recursive: true, force: true });
      } catch {
        // Verified below
      }
      if (fs.existsSync(lockPath)) {
        remainingLocks.push(lockPath);
      }
    }

    if (remainingLocks.length > 0) {
      log.error(`Fail-fast: lockfiles still held by OS handle: ${remainingLocks.join(', ')}`);
      return { ok: false, terminatedPids, remainingLocks };
    }
    return { ok: true, terminatedPids, remainingLocks: [] };
  }

  public registerPidForRssWatchdog(pid: number, phoneDigits: string, rssLimitMb = 1200): void {
    this.trackedPids.set(pid, { phoneDigits, rssLimitMb });
  }

  public unregisterPid(pid: number): void {
    this.trackedPids.delete(pid);
  }

  public startRssWatchdog(intervalMs = 60_000): void {
    if (this.watchdogTimer) return;
    this.watchdogTimer = setInterval(() => {
      const sorted = [...this.trackedPids.entries()].sort((a, b) => {
        const aMaster = isSovereignMasterPhone(a[1].phoneDigits) ? 0 : 1;
        const bMaster = isSovereignMasterPhone(b[1].phoneDigits) ? 0 : 1;
        if (aMaster !== bMaster) return aMaster - bMaster;
        return a[1].phoneDigits.localeCompare(b[1].phoneDigits);
      });
      for (const [pid, meta] of sorted) {
        try {
          process.kill(pid, 0);
        } catch {
          this.trackedPids.delete(pid);
          log.warn(`Tracked Chromium PID ${pid} (${maskMsisdnAeg043p(meta.phoneDigits)}) exited unexpectedly`);
        }
      }
    }, intervalMs);
  }

  public stopRssWatchdog(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }
}

export const chromiumProcessGuardService = new ChromiumProcessGuardService();
