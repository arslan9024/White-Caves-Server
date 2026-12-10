import fs from 'fs';
import path from 'path';

export const STALE_LOCK_FILENAMES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'lockfile',
] as const;

export interface LockCleanResult {
  cleaned: string[];
  errors: string[];
}

export function isStaleLockFile(filename: string): boolean {
  return (STALE_LOCK_FILENAMES as readonly string[]).includes(path.basename(filename));
}

export function findStaleLockFiles(sessionDir: string): string[] {
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return [];
  }

  const found: string[] = [];
  for (const name of STALE_LOCK_FILENAMES) {
    const fullPath = path.join(sessionDir, name);
    try {
      if (fs.lstatSync(fullPath)) {
        found.push(fullPath);
      }
    } catch {
      // File does not exist
    }
  }
  return found;
}

export function cleanStaleSessionLocks(sessionDir: string): LockCleanResult {
  const staleFiles = findStaleLockFiles(sessionDir);
  const cleaned: string[] = [];
  const errors: string[] = [];

  for (const filePath of staleFiles) {
    try {
      fs.unlinkSync(filePath);
      cleaned.push(filePath);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${filePath}: ${msg}`);
    }
  }

  return { cleaned, errors };
}
