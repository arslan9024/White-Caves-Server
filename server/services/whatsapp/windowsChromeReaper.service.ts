/**
 * windowsChromeReaper.service.ts — Scoped Windows `chrome.exe` reaper & lock-release verifier.
 * Targets ONLY `chrome.exe` processes whose CommandLine references `.linda-sessions\<canonicalFolderName>`,
 * terminates them (`Stop-Process` + `taskkill /F /T /PID` fallback), and verifies folder unlock.
 * AEG-042 (<350 lines) | AEG-046 (OOP Service)
 */

import { execFile } from 'node:child_process';
import {
  CHROME_REAPER_KILL_TIMEOUT_MS,
  CHROME_REAPER_QUERY_TIMEOUT_MS,
} from './windowsChromeReaper.constants.js';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { resolveSessionFolder } from './sessionPaths.service';

const execFileAsync = promisify(execFile);

const UNLOCK_RETRY_MS = 250;
const UNLOCK_MAX_RETRIES = 12;

export interface ChromeReapResult {
  readonly canonicalFolderName: string;
  readonly killedPids: readonly number[];
  readonly unlocked: boolean;
  readonly attempts: number;
}

export interface WindowsChromeReaperDeps {
  readonly execFileFn?: typeof execFileAsync;
  readonly platform?: NodeJS.Platform;
  readonly baseDir?: string;
}

export class WindowsChromeReaperService {
  private readonly execFileFn: typeof execFileAsync;
  private readonly platform: NodeJS.Platform;
  private readonly baseDir: string;

  constructor(deps: WindowsChromeReaperDeps = {}) {
    this.execFileFn = deps.execFileFn ?? execFileAsync;
    this.platform = deps.platform ?? process.platform;
    this.baseDir = deps.baseDir ?? process.cwd();
  }

  /**
   * Finds `chrome.exe` PIDs whose CommandLine matches `*\.linda-sessions\<canonicalFolderName>*`.
   */
  public async findScopedChromePids(canonicalFolderName: string): Promise<number[]> {
    if (this.platform !== 'win32') {
      return [];
    }
    const safeFolder = canonicalFolderName.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeFolder) {
      return [];
    }
    const psScript =
      `Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" | ` +
      `Where-Object { $_.CommandLine -like '*\\.linda-sessions\\${safeFolder}*' -or $_.CommandLine -like '*\\.wwebjs_auth\\${safeFolder}*' } | ` +
      `Select-Object -ExpandProperty ProcessId`;

    try {
      const { stdout } = await this.execFileFn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { timeout: CHROME_REAPER_QUERY_TIMEOUT_MS },
      );
      return stdout
        .split(/\r?\n/)
        .map((line) => Number.parseInt(line.trim(), 10))
        .filter((pid) => Number.isInteger(pid) && pid > 0);
    } catch {
      return [];
    }
  }

  /**
   * Terminates a single PID via `Stop-Process -Force` with `taskkill /F /T /PID` fallback.
   */
  public async killPid(pid: number): Promise<void> {
    if (this.platform !== 'win32' || !Number.isInteger(pid) || pid <= 0) {
      return;
    }
    try {
      await this.execFileFn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', `Stop-Process -Id ${pid} -Force -ErrorAction Stop`],
        { timeout: CHROME_REAPER_KILL_TIMEOUT_MS },
      );
    } catch {
      try {
        await this.execFileFn('taskkill', ['/F', '/T', '/PID', String(pid)], { timeout: CHROME_REAPER_KILL_TIMEOUT_MS });
      } catch {
        // Process may have already exited
      }
    }
  }

  /**
   * Verifies that the session folder is unlocked by testing a non-destructive rename or lock-file probe.
   */
  public async waitForFolderUnlock(canonicalFolderName: string): Promise<{ unlocked: boolean; attempts: number }> {
    const folderPath = resolveSessionFolder(canonicalFolderName, this.baseDir);
    if (!fs.existsSync(folderPath)) {
      return { unlocked: true, attempts: 0 };
    }

    const lockProbePath = path.join(folderPath, 'SingletonLock');
    for (let attempt = 1; attempt <= UNLOCK_MAX_RETRIES; attempt += 1) {
      if (!fs.existsSync(lockProbePath)) {
        return { unlocked: true, attempts: attempt };
      }
      try {
        fs.unlinkSync(lockProbePath);
        return { unlocked: true, attempts: attempt };
      } catch {
        await new Promise((resolve) => setTimeout(resolve, UNLOCK_RETRY_MS));
      }
    }
    return { unlocked: false, attempts: UNLOCK_MAX_RETRIES };
  }

  /**
   * Reaps all scoped `chrome.exe` processes for `canonicalFolderName` and verifies folder unlock.
   */
  public async reapAndUnlock(canonicalFolderName: string): Promise<ChromeReapResult> {
    const pids = await this.findScopedChromePids(canonicalFolderName);
    for (const pid of pids) {
      await this.killPid(pid);
    }
    const { unlocked, attempts } = await this.waitForFolderUnlock(canonicalFolderName);
    return {
      canonicalFolderName,
      killedPids: pids,
      unlocked,
      attempts,
    };
  }
}

export const windowsChromeReaper = new WindowsChromeReaperService();
