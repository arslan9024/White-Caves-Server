// server/services/whatsapp/chromiumProfileLock.fp.ts (< 350 lines | AEG-042, AEG-046)
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const CHROMIUM_SINGLETON_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
] as const;

export function resolveSessionProfileDir(authRoot: string, sessionId: string): string {
  return path.resolve(authRoot, sessionId);
}

export function isSingletonLockPresent(profileDir: string): boolean {
  return CHROMIUM_SINGLETON_FILES.some((fileName) =>
    fs.existsSync(path.join(profileDir, fileName)),
  );
}

async function isChromeProcessActiveForProfile(profileDir: string): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  try {
    const escapedDir = profileDir.replace(/'/g, "''").toLowerCase();
    const { stdout } = await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains('${escapedDir}') } | Select-Object -First 1 -ExpandProperty ProcessId`,
    ]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

export async function cleanStaleSingletonLocks(
  profileDir: string,
): Promise<{ cleaned: string[]; activeProcessDetected: boolean }> {
  if (!isSingletonLockPresent(profileDir)) {
    return { cleaned: [], activeProcessDetected: false };
  }
  const active = await isChromeProcessActiveForProfile(profileDir);
  if (active) {
    return { cleaned: [], activeProcessDetected: true };
  }
  const cleaned: string[] = [];
  for (const fileName of CHROMIUM_SINGLETON_FILES) {
    const target = path.join(profileDir, fileName);
    try {
      await fsPromises.unlink(target);
      cleaned.push(fileName);
    } catch {
      // Ignore missing or already-unlinked lock files
    }
  }
  return { cleaned, activeProcessDetected: false };
}
