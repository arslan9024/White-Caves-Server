/**
 * fleetLockHygiene.fp.ts — Pure functional helpers for WhatsApp fleet lock cleanup,
 * Master-First SIM sorting, and AEG-043-P SIM phone masking.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import fs from 'node:fs';
import path from 'node:path';

export const CHROMIUM_SINGLETON_LOCKS = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
  'LOCK',
] as const;

export const PRIMARY_MASTER_DIGITS = '971505760056';

export interface CleanLocksResult {
  simId: string;
  maskedSimId: string;
  sessionDir: string;
  removed: string[];
  errors: string[];
}

export interface FleetSimSortable {
  simId?: string;
  phoneNumber?: string;
  isPrimaryMaster?: boolean;
  role?: string;
}

/**
 * Masks a SIM phone number or ID to `***XXXX` per AEG-043-P.
 */
export function maskSimPhone(simId: string): string {
  const digits = simId.replace(/\D/g, '');
  if (digits.length <= 4) {
    return `***${digits || '0000'}`;
  }
  return `***${digits.slice(-4)}`;
}

/**
 * Resolves the LocalAuth session directory for a SIM ID.
 */
export function resolveSimSessionDir(authDir: string, simId: string): string {
  const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(authDir, `session-${safeId}`);
}

/**
 * Removes stale Chromium `SingletonLock`, `SingletonCookie`, `SingletonSocket`,
 * and `LOCK` files from `<authDir>/session-<simId>` prior to client launch.
 */
export function cleanStaleChromiumLocks(authDir: string, simId: string): CleanLocksResult {
  const sessionDir = resolveSimSessionDir(authDir, simId);
  const maskedSimId = maskSimPhone(simId);
  const removed: string[] = [];
  const errors: string[] = [];

  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return { simId, maskedSimId, sessionDir, removed, errors };
  }

  const candidateDirs = [sessionDir, path.join(sessionDir, 'Default')];
  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const lockName of CHROMIUM_SINGLETON_LOCKS) {
      const lockPath = path.join(dir, lockName);
      try {
        fs.lstatSync(lockPath);
        fs.rmSync(lockPath, { force: true });
        removed.push(dir === sessionDir ? lockName : `Default/${lockName}`);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'ENOENT') {
          errors.push(`${lockName}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  return { simId, maskedSimId, sessionDir, removed, errors };
}

function isMasterSim(sim: FleetSimSortable): boolean {
  if (sim.isPrimaryMaster === true) return true;
  if (sim.role?.toUpperCase() === 'MASTER') return true;
  const digits = (sim.phoneNumber ?? sim.simId ?? '').replace(/\D/g, '');
  return digits === PRIMARY_MASTER_DIGITS;
}

/**
 * Sorts fleet SIMs so the Primary Master SIM always boots first,
 * followed by remaining SIMs in deterministic order.
 */
export function sortFleetSimsMasterFirst<T extends FleetSimSortable>(sims: readonly T[]): T[] {
  return [...sims].sort((a, b) => {
    const aMaster = isMasterSim(a) ? 0 : 1;
    const bMaster = isMasterSim(b) ? 0 : 1;
    return aMaster - bMaster;
  });
}

export interface ChromeProcessEntry {
  readonly pid: number;
  readonly commandLine: string;
}

export const DEFAULT_LOCK_BACKOFF_BASE_MS = 150;
export const DEFAULT_LOCK_BACKOFF_MAX_MS = 2_400;

export function isScopedWhatsAppChromeProcess(commandLine: string, simId?: string): boolean {
  if (!commandLine) return false;
  const normalized = commandLine.toLowerCase();
  if (simId) {
    const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    if (!safeId) return false;
    return normalized.includes(`session-${safeId}`);
  }
  return normalized.includes('.wwebjs_auth') || /session-[a-z0-9_-]+/i.test(commandLine);
}

export function filterScopedChromiumPids(
  processes: readonly ChromeProcessEntry[],
  simId?: string
): number[] {
  const pids: number[] = [];
  for (const proc of processes) {
    if (
      Number.isInteger(proc.pid) &&
      proc.pid > 0 &&
      isScopedWhatsAppChromeProcess(proc.commandLine, simId)
    ) {
      pids.push(proc.pid);
    }
  }
  return pids;
}

export function computeLockRetryBackoffMs(
  attempt: number,
  baseMs: number = DEFAULT_LOCK_BACKOFF_BASE_MS,
  maxMs: number = DEFAULT_LOCK_BACKOFF_MAX_MS
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const safeBase = Math.max(0, baseMs);
  const safeMax = Math.max(safeBase, maxMs);
  return Math.min(safeMax, safeBase * Math.pow(2, safeAttempt));
}

export const CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
] as const;

export interface ProcessCommandEntry {
  pid: number;
  commandLine: string;
}

export function matchScopedChromePids(
  processes: readonly ProcessCommandEntry[],
  simId?: string,
): number[] {
  const scopeToken = simId ? `session-${simId}` : '.wwebjs_auth';
  const pids: number[] = [];
  for (const proc of processes) {
    const cmd = proc.commandLine || '';
    if (!/chrome(\.exe)?|chromium/i.test(cmd)) continue;
    if (cmd.includes('.wwebjs_auth') && (!simId || cmd.includes(scopeToken))) {
      pids.push(proc.pid);
    }
  }
  return pids;
}

export function cleanScopedLocks(
  sessionDir: string,
  maxRetries = 3,
  baseBackoffMs = 50,
): { removed: string[]; errors: string[] } {
  const removed: string[] = [];
  const errors: string[] = [];
  if (!sessionDir || !fs.existsSync(sessionDir)) return { removed, errors };

  for (const lockName of CHROMIUM_LOCK_FILES) {
    const target = path.join(sessionDir, lockName);
    if (!fs.existsSync(target)) continue;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        fs.rmSync(target, { force: true });
        removed.push(target);
        break;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if ((code === 'EPERM' || code === 'EBUSY') && attempt < maxRetries) {
          const end = Date.now() + baseBackoffMs * (attempt + 1);
          while (Date.now() < end) {
            // Bounded wait
          }
          continue;
        }
        errors.push(`${lockName}: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
    }
  }
  return { removed, errors };
}
