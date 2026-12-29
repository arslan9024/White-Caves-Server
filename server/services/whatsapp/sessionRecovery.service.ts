/**
 * sessionRecovery.fp.ts — Pure functional helpers for WhatsApp session recovery:
 * stale Chromium lockfile detection, session directory integrity validation,
 * newest valid backup snapshot selection, staggered boot delays, and
 * exponential backoff with jitter.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  RECOVERY_LOCK_FILENAMES,
  REQUIRED_SESSION_SUBDIRS,
  DEFAULT_STAGGER_DELAY_MS,
  DEFAULT_BACKOFF_BASE_MS,
  DEFAULT_BACKOFF_MAX_MS,
  DEFAULT_JITTER_RATIO,
} from './sessionRecovery.constants.js';

export {
  RECOVERY_LOCK_FILENAMES,
  REQUIRED_SESSION_SUBDIRS,
  DEFAULT_STAGGER_DELAY_MS,
  DEFAULT_BACKOFF_BASE_MS,
  DEFAULT_BACKOFF_MAX_MS,
  DEFAULT_JITTER_RATIO,
};

export interface SessionIntegrityReport {
  valid: boolean;
  sessionDir: string;
  missingPaths: string[];
  staleLocks: string[];
}

export * from './sessionSnapshotVault.service.js';
export * from './sessionVaultRestore.service.js';

/**
 * Identifies stale Chromium lockfiles (`SingletonLock`, `SingletonSocket`,
 * `SingletonCookie`, `LOCK`) inside a `.wwebjs_auth/session-*` directory.
 */
export function identifyStaleChromiumLocks(sessionDir: string): string[] {
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return [];
  }

  const found: string[] = [];
  for (const filename of RECOVERY_LOCK_FILENAMES) {
    const candidate = path.join(sessionDir, filename);
    try {
      fs.lstatSync(candidate);
      found.push(candidate);
    } catch {
      // Lockfile does not exist
    }
  }
  return found;
}

/**
 * Purges stale Chromium lockfiles from a session directory.
 */
export function purgeStaleChromiumLocks(sessionDir: string): {
  removed: string[];
  errors: string[];
} {
  const locks = identifyStaleChromiumLocks(sessionDir);
  const removed: string[] = [];
  const errors: string[] = [];

  for (const lockPath of locks) {
    try {
      fs.rmSync(lockPath, { force: true });
      removed.push(lockPath);
    } catch (err) {
      errors.push(`${path.basename(lockPath)}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { removed, errors };
}

/**
 * Validates session directory integrity by checking `Default/Local Storage`
 * and `Default/IndexedDB` existence, plus reporting any stale lockfiles.
 */
export function validateSessionDirIntegrity(sessionDir: string): SessionIntegrityReport {
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return {
      valid: false,
      sessionDir,
      missingPaths: [...REQUIRED_SESSION_SUBDIRS],
      staleLocks: [],
    };
  }

  const missingPaths: string[] = [];
  for (const relSubdir of REQUIRED_SESSION_SUBDIRS) {
    const target = path.join(sessionDir, relSubdir);
    if (!fs.existsSync(target)) {
      missingPaths.push(relSubdir);
    }
  }

  const staleLocks = identifyStaleChromiumLocks(sessionDir);

  return {
    valid: missingPaths.length === 0,
    sessionDir,
    missingPaths,
    staleLocks,
  };
}

export interface LocalAuthIntegrityResult {
  valid: boolean;
  reason: string;
  hasSessionKeys: boolean;
  loggedOutMarker: boolean;
}

/**
 * AEG-043-P: Masks phone numbers/session IDs to `***XXXX` in logs and Socket.IO payloads.
 */
export function maskPhoneNumber(rawPhone: string): string {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '***0000';
  return `***${digits.slice(-4)}`;
}

/**
 * Cryptographic pre-flight: verifies non-empty IndexedDB/Local Storage session keys
 * and detects LOGGED_OUT / UNPAIRED markers before skipping vault restore.
 */
export function validateLocalAuthIntegrity(sessionDir: string): LocalAuthIntegrityResult {
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return { valid: false, reason: 'MISSING_SESSION_DIR', hasSessionKeys: false, loggedOutMarker: false };
  }
  const markers = ['LOGGED_OUT', 'UNPAIRED', '.logged_out', '.unpaired'];
  for (const marker of markers) {
    if (fs.existsSync(path.join(sessionDir, marker))) {
      return { valid: false, reason: `MARKER_${marker.toUpperCase()}`, hasSessionKeys: false, loggedOutMarker: true };
    }
  }
  const base = validateSessionDirIntegrity(sessionDir);
  if (!base.valid) {
    return { valid: false, reason: `MISSING_${base.missingPaths.join(',')}`, hasSessionKeys: false, loggedOutMarker: false };
  }
  const localStorageDir = path.join(sessionDir, 'Default', 'Local Storage');
  const indexedDbDir = path.join(sessionDir, 'Default', 'IndexedDB');
  const hasLs = fs.existsSync(localStorageDir) && fs.readdirSync(localStorageDir).length > 0;
  const hasIdb = fs.existsSync(indexedDbDir) && fs.readdirSync(indexedDbDir).length > 0;
  if (!hasLs || !hasIdb) {
    return { valid: false, reason: 'EMPTY_SESSION_KEYS', hasSessionKeys: false, loggedOutMarker: false };
  }
  return { valid: true, reason: 'OK', hasSessionKeys: true, loggedOutMarker: false };
}

/**
 * Normalizes `tar` extraction root directory names so `canonicalAuthSessionId`
 * (e.g. `session-master` or `session-971505760056`) and `session-${digits}` always
 * resolve to the exact directory expected by Puppeteer `LocalAuth` on first boot.
 */
export function normalizeTarExtractionRoot(
  authRoot: string,
  expectedSessionId: string,
  candidateSessionIds: readonly string[] = [],
): { aligned: boolean; targetDir: string; sourceDir?: string } {
  const targetDir = path.join(authRoot, expectedSessionId);
  if (fs.existsSync(path.join(targetDir, 'Default'))) {
    return { aligned: true, targetDir };
  }
  for (const candidate of candidateSessionIds) {
    if (!candidate || candidate === expectedSessionId) continue;
    const candidateDir = path.join(authRoot, candidate);
    if (fs.existsSync(path.join(candidateDir, 'Default'))) {
      fs.renameSync(candidateDir, targetDir);
      return { aligned: true, targetDir, sourceDir: candidateDir };
    }
  }
  return { aligned: false, targetDir };
}



/**
 * Computes staggered boot delay for a SIM at `index` (e.g., 12s between SIMs).
 */
export function computeStaggeredBootDelayMs(
  index: number,
  staggerMs: number = DEFAULT_STAGGER_DELAY_MS,
): number {
  if (index <= 0 || staggerMs <= 0) return 0;
  return index * staggerMs;
}

/**
 * Computes exponential backoff interval with symmetric jitter.
 * `randomFn` is injectable for deterministic unit testing.
 */
export function computeExponentialBackoffMs(
  attempt: number,
  options: {
    baseMs?: number;
    maxMs?: number;
    jitterRatio?: number;
    randomFn?: () => number;
  } = {},
): number {
  const baseMs = options.baseMs ?? DEFAULT_BACKOFF_BASE_MS;
  const maxMs = options.maxMs ?? DEFAULT_BACKOFF_MAX_MS;
  const jitterRatio = options.jitterRatio ?? DEFAULT_JITTER_RATIO;
  const randomFn = options.randomFn ?? Math.random;

  const safeAttempt = Math.max(0, Math.floor(attempt));
  const rawDelay = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
  const jitterSpread = rawDelay * jitterRatio;
  const jitterOffset = (randomFn() * 2 - 1) * jitterSpread;

  return Math.max(0, Math.round(rawDelay + jitterOffset));
}

/**
 * Best-effort termination of orphaned Chromium processes whose command line
 * references `sessionDir` (prevents Windows EPERM/EBUSY file-lock errors).
 */
export function terminateOrphanedChromiumForSession(sessionDir: string): boolean {
  if (!sessionDir) return false;
  const sessionFolder = path.basename(sessionDir);
  if (!sessionFolder) return false;

  try {
    if (process.platform === 'win32') {
      const escaped = sessionFolder.replace(/'/g, "''");
      execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='chrome-headless-shell.exe'" | Where-Object { $_.CommandLine -like '*${escaped}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
        { stdio: 'ignore', timeout: 5_000 },
      );
      return true;
    }
    execFileSync('pkill', ['-f', sessionFolder], { stdio: 'ignore', timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}



export interface FleetSimSortable {
  phoneDigits: string;
  role?: string;
  tier?: string;
  isPrimary?: boolean;
}

export function isMasterSimEntry(sim: FleetSimSortable): boolean {
  return (
    sim.isPrimary === true ||
    sim.role?.toUpperCase() === 'MASTER' ||
    sim.tier === 'PRIMARY_MASTER_CLOSER'
  );
}

/**
 * Sorts a fleet SIM list so the primary Master SIM executes first (index 0, delayMs = 0),
 * while Hunter/Campaign SIMs stagger after it in their original relative order.
 */
export function sortFleetSimsMasterFirst<T extends FleetSimSortable>(sims: readonly T[]): T[] {
  const masters: T[] = [];
  const others: T[] = [];
  for (const sim of sims) {
    if (isMasterSimEntry(sim)) {
      masters.push(sim);
    } else {
      others.push(sim);
    }
  }
  return [...masters, ...others];
}

export interface SimAutoHealHealthInput {
  phoneDigits: string;
  status: string;
  underReview?: boolean;
  lastAttemptMs?: number;
  attemptCount?: number;
  dailyPairingCount?: number;
  dailyPairingCap?: number;
}

export interface SimAutoHealDecision {
  shouldHeal: boolean;
  reason: 'UNDER_REVIEW' | 'ALREADY_READY' | 'DAILY_PAIRING_CAP' | 'COOLDOWN_ACTIVE' | 'ELIGIBLE';
  remainingCooldownMs?: number;
}

export const DEFAULT_DAILY_PAIRING_CAP = 5;

/**
 * Pure predicate deciding whether a SIM is eligible for auto-healing at `nowMs`,
 * respecting UNDER_REVIEW locks, exponential backoff cooldowns, and daily pairing caps.
 */
export function shouldAutoHealSim(
  simHealth: SimAutoHealHealthInput,
  nowMs: number = Date.now(),
): SimAutoHealDecision {
  if (simHealth.underReview || simHealth.status === 'UNDER_REVIEW') {
    return { shouldHeal: false, reason: 'UNDER_REVIEW' };
  }
  if (simHealth.status === 'READY') {
    return { shouldHeal: false, reason: 'ALREADY_READY' };
  }

  const cap = simHealth.dailyPairingCap ?? DEFAULT_DAILY_PAIRING_CAP;
  if ((simHealth.dailyPairingCount ?? 0) >= cap) {
    return { shouldHeal: false, reason: 'DAILY_PAIRING_CAP' };
  }

  const attempt = Math.max(0, simHealth.attemptCount ?? 0);
  if (simHealth.lastAttemptMs !== undefined && attempt > 0) {
    const cooldownMs = computeExponentialBackoffMs(attempt - 1, { jitterRatio: 0 });
    const elapsedMs = Math.max(0, nowMs - simHealth.lastAttemptMs);
    if (elapsedMs < cooldownMs) {
      return {
        shouldHeal: false,
        reason: 'COOLDOWN_ACTIVE',
        remainingCooldownMs: cooldownMs - elapsedMs,
      };
    }
  }

  return { shouldHeal: true, reason: 'ELIGIBLE' };
}


