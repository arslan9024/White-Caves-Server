import fs from 'fs';
import path from 'path';
import {
  CHROMIUM_LOCK_PATTERNS,
  FLEET_RUNTIME_STATES,
  type FleetRuntimeState,
} from './fleetReconnect.constants.js';

export const STALE_LOCK_FILENAMES = CHROMIUM_LOCK_PATTERNS;

export interface LockCleanResult {
  cleaned: string[];
  errors: string[];
}

export function buildSessionDirPath(authRoot: string, phoneDigitsOrSession: string): string {
  const safeId = phoneDigitsOrSession.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^session-/, '');
  return path.join(authRoot, `session-${safeId}`);
}

export function reconcileSimRuntimeState(params: {
  dbPaired: boolean;
  liveSocketReady: boolean;
  phoneUnlinked: boolean;
  underReview?: boolean;
}): FleetRuntimeState {
  if (params.underReview) {
    return FLEET_RUNTIME_STATES.UNDER_REVIEW;
  }
  if (params.phoneUnlinked) {
    return FLEET_RUNTIME_STATES.AUTH_EXPIRED;
  }
  if (params.liveSocketReady) {
    return FLEET_RUNTIME_STATES.READY;
  }
  if (params.dbPaired) {
    return FLEET_RUNTIME_STATES.PAIRED_STALE;
  }
  return FLEET_RUNTIME_STATES.DISCONNECTED;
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
