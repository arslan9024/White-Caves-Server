/**
 * @file server/services/whatsapp/recovery/simProcessGuard.fp.ts
 * @description Pure helpers for Windows EPERM-safe session directory retirement & lock cleanup.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP), AEG-047 (Strict TypeScript)
 */

import fs from 'node:fs';
import path from 'node:path';

const LOCK_FILES = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'] as const;

export function cleanSessionLocks(sessionDir: string): number {
  if (!fs.existsSync(sessionDir)) return 0;
  let cleaned = 0;
  for (const lockFile of LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockFile);
    if (!fs.existsSync(lockPath)) continue;
    try {
      fs.rmSync(lockPath, { force: true });
      cleaned += 1;
    } catch {
      // Best-effort lock cleanup
    }
  }
  return cleaned;
}

export function retireSessionDirIfLocked(sessionDir: string, sessionsRoot: string): boolean {
  if (!fs.existsSync(sessionDir)) return false;
  const retiredRoot = path.resolve(sessionsRoot, '..', '.retired');
  const target = path.join(retiredRoot, `${path.basename(sessionDir)}-${Date.now()}`);
  try {
    fs.mkdirSync(retiredRoot, { recursive: true });
    fs.renameSync(sessionDir, target);
    return true;
  } catch {
    return false;
  }
}
