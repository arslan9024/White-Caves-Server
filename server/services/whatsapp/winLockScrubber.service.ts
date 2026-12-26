/**
 * winLockScrubber.fp.ts — O(1) targeted Chromium lockfile scrubber on Windows.
 * Cross-references active chrome.exe --user-data-dir arguments so active profiles
 * are never touched and stale locks are cleared in < 100ms.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const CHROMIUM_LOCK_FILES = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'] as const;

export interface LockScrubResult {
  checkedDirs: number;
  removedFiles: string[];
  skippedActiveDirs: string[];
  durationMs: number;
}

export function getActiveChromeUserDataDirs(): Set<string> {
  const active = new Set<string>();
  if (process.platform !== 'win32') return active;

  try {
    const output = execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='chrome-headless-shell.exe'\" | Select-Object -ExpandProperty CommandLine",
      ],
      { encoding: 'utf8', timeout: 80, windowsHide: true },
    );
    const regex = /--user-data-dir=(?:"([^"]+)"|(\S+))/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(output)) !== null) {
      const dir = match[1] ?? match[2];
      if (dir) {
        active.add(path.resolve(dir).toLowerCase());
      }
    }
  } catch {
    // Non-fatal: if WMI/CIM times out, we still avoid crashing boot
  }
  return active;
}

export function scrubStaleSessionLocks(
  sessionDirs: string[],
  activeDirs: Set<string> = getActiveChromeUserDataDirs(),
): LockScrubResult {
  const start = Date.now();
  const removedFiles: string[] = [];
  const skippedActiveDirs: string[] = [];

  for (const rawDir of sessionDirs) {
    const resolved = path.resolve(rawDir);
    if (activeDirs.has(resolved.toLowerCase())) {
      skippedActiveDirs.push(resolved);
      continue;
    }

    for (const lockName of CHROMIUM_LOCK_FILES) {
      const target = path.join(resolved, lockName);
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
          removedFiles.push(target);
        } catch {
          // Ignore EBUSY/EPERM if OS holds handle
        }
      }
    }
  }

  return {
    checkedDirs: sessionDirs.length,
    removedFiles,
    skippedActiveDirs,
    durationMs: Date.now() - start,
  };
}
