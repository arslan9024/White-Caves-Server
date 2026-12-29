/**
 * fleetLockHygieneIo.service.ts — Pure functional helpers for WhatsApp fleet lock cleanup,
 * Master-First sorting, and AEG-043-P phone masking.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import fs from 'node:fs';
import path from 'node:path';
import { maskSimPhone } from './masterRecoveryErrors.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

export { maskSimPhone };

export const CHROMIUM_SINGLETON_LOCKS = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
  'LOCK',
] as const;

export const PRIMARY_MASTER_DIGITS = FLEET_MASTER_PHONE_DIGITS;

export interface CleanLocksResult {
  phoneDigits: string;
  maskedPhone: string;
  sessionDir: string;
  removed: string[];
  errors: string[];
}

export interface FleetSimSortable {
  phoneDigits?: string;
  phoneNumber?: string;
  isPrimaryMaster?: boolean;
  role?: string;
}

/**
 * Resolves the LocalAuth session directory for a canonical `phoneDigits` identifier.
 */
export function resolveSimSessionDir(authDir: string, phoneDigits: string): string {
  const safeId = phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(authDir, `session-${safeId}`);
}

/**
 * Removes stale Chromium `SingletonLock`, `SingletonCookie`, `SingletonSocket`,
 * and `LOCK` files from `<authDir>/session-<phoneDigits>` prior to client launch.
 */
export function cleanStaleChromiumLocks(authDir: string, phoneDigits: string): CleanLocksResult {
  const sessionDir = resolveSimSessionDir(authDir, phoneDigits);
  const maskedPhone = maskSimPhone(phoneDigits);
  const removed: string[] = [];
  const errors: string[] = [];

  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return { phoneDigits, maskedPhone, sessionDir, removed, errors };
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

  return { phoneDigits, maskedPhone, sessionDir, removed, errors };
}

function isMasterLine(sim: FleetSimSortable): boolean {
  if (sim.isPrimaryMaster === true) return true;
  if (sim.role?.toUpperCase() === 'MASTER') return true;
  const digits = (sim.phoneNumber ?? sim.phoneDigits ?? '').replace(/\D/g, '');
  return digits === PRIMARY_MASTER_DIGITS;
}

/**
 * Sorts fleet lines so the Primary Master always boots first,
 * followed by remaining lines in deterministic `phoneDigits` order.
 */
export function sortFleetSimsMasterFirst<T extends FleetSimSortable>(sims: readonly T[]): T[] {
  return [...sims].sort((a, b) => {
    const aMaster = isMasterLine(a) ? 0 : 1;
    const bMaster = isMasterLine(b) ? 0 : 1;
    if (aMaster !== bMaster) return aMaster - bMaster;
    return (a.phoneDigits ?? '').localeCompare(b.phoneDigits ?? '');
  });
}

export interface ChromeProcessEntry {
  readonly pid: number;
  readonly commandLine: string;
}

export const DEFAULT_LOCK_BACKOFF_BASE_MS = 150;
export const DEFAULT_LOCK_BACKOFF_MAX_MS = 2_400;

export function isScopedWhatsAppChromeProcess(commandLine: string, phoneDigits?: string): boolean {
  if (!commandLine) return false;
  const normalized = commandLine.toLowerCase();
  if (phoneDigits) {
    const safeId = phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
    if (!safeId) return false;
    return normalized.includes(`session-${safeId}`);
  }
  return normalized.includes('.wwebjs_auth') || /session-[a-z0-9_-]+/i.test(commandLine);
}

export function filterScopedChromiumPids(
  processes: readonly ChromeProcessEntry[],
  phoneDigits?: string
): number[] {
  const pids: number[] = [];
  for (const proc of processes) {
    if (
      Number.isInteger(proc.pid) &&
      proc.pid > 0 &&
      isScopedWhatsAppChromeProcess(proc.commandLine, phoneDigits)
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
  phoneDigits?: string,
): number[] {
  const scopeToken = phoneDigits ? `session-${phoneDigits}` : '.wwebjs_auth';
  const pids: number[] = [];
  for (const proc of processes) {
    const cmd = proc.commandLine || '';
    if (!/chrome(\.exe)?|chromium/i.test(cmd)) continue;
    if (cmd.includes('.wwebjs_auth') && (!phoneDigits || cmd.includes(scopeToken))) {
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
