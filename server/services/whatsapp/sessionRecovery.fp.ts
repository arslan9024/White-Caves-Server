/**
 * sessionRecovery.fp.ts — Pure functional helpers for WhatsApp session recovery:
 * stale Chromium lockfile detection, session directory integrity validation,
 * newest valid backup snapshot selection, staggered boot delays, and
 * exponential backoff with jitter.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const RECOVERY_LOCK_FILENAMES = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'LOCK',
] as const;

export const REQUIRED_SESSION_SUBDIRS = [
  path.join('Default', 'Local Storage'),
  path.join('Default', 'IndexedDB'),
] as const;

export const DEFAULT_STAGGER_DELAY_MS = 12_000;
export const DEFAULT_BACKOFF_BASE_MS = 5_000;
export const DEFAULT_BACKOFF_MAX_MS = 300_000;
export const DEFAULT_JITTER_RATIO = 0.25;

export interface SessionIntegrityReport {
  valid: boolean;
  sessionDir: string;
  missingPaths: string[];
  staleLocks: string[];
}

export interface BackupSnapshotCandidate {
  name: string;
  fullPath: string;
  mtimeMs: number;
  valid: boolean;
}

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

/**
 * Selects the newest valid snapshot directory from `.wwebjs_auth_backups/<simId>/`
 * if the active session folder is missing or corrupt.
 */
export function selectNewestValidBackupSnapshot(
  backupsRoot: string,
  simId: string,
): BackupSnapshotCandidate | null {
  const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '');
  const simBackupDir = path.join(backupsRoot, safeId);
  if (!safeId || !fs.existsSync(simBackupDir)) {
    return null;
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(simBackupDir, { withFileTypes: true });
  } catch {
    return null;
  }

  const candidates: BackupSnapshotCandidate[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(simBackupDir, entry.name);
    const integrity = validateSessionDirIntegrity(fullPath);
    if (!integrity.valid) continue;

    try {
      const stat = fs.statSync(fullPath);
      candidates.push({
        name: entry.name,
        fullPath,
        mtimeMs: stat.mtimeMs,
        valid: true,
      });
    } catch {
      // Skip unreadable directory
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0];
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
      execSync(
        `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='chrome.exe'\\" | Where-Object { $_.CommandLine -like '*${escaped}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`,
        { stdio: 'ignore', timeout: 5_000 },
      );
      return true;
    }
    execSync(`pkill -f "${sessionFolder}" || true`, { stdio: 'ignore', timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies a backup snapshot into `sessionDir` with retry on Windows EPERM/EBUSY.
 */
export function copySnapshotWithRetry(
  sourceDir: string,
  targetDir: string,
  maxRetries: number = 3,
): { ok: boolean; attempts: number; error?: string } {
  let attempts = 0;
  let lastError: string | undefined;

  while (attempts < maxRetries) {
    attempts += 1;
    try {
      fs.mkdirSync(targetDir, { recursive: true });
      fs.cpSync(sourceDir, targetDir, { recursive: true, force: true });
      return { ok: true, attempts };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code ?? '';
      lastError = err instanceof Error ? err.message : String(err);
      if (code === 'EPERM' || code === 'EBUSY') {
        terminateOrphanedChromiumForSession(targetDir);
        continue;
      }
      break;
    }
  }

  return { ok: false, attempts, error: lastError };
}

export interface FleetSimSortable {
  simId: string;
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
  simId: string;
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

export * from './sessionVaultIntegrity.fp.js';
import { validateSnapshotSha256 } from './sessionVaultIntegrity.fp.js';

export interface VaultRestoreResult {
  simId: string;
  restored: boolean;
  reason: 'LIVE_VALID' | 'RESTORED_FROM_VAULT' | 'NO_VALID_BACKUP' | 'RESTORE_FAILED';
  sourceDir?: string;
}

/**
 * Verifies live `.wwebjs_auth/session-<simId>` integrity; if missing or corrupted,
 * validates `.wwebjs_auth_backups/<simId>` via `snapshot.sha256.json` and restores it.
 */
export function verifyAndRestoreSessionVault(
  authDir: string,
  backupDir: string,
  simId: string,
): VaultRestoreResult {
  const safeId = simId.replace(/[^a-zA-Z0-9_-]/g, '');
  const sessionDir = path.join(authDir, `session-${safeId}`);
  const liveReport = validateSessionDirIntegrity(sessionDir);
  if (liveReport.valid) {
    return { simId, restored: false, reason: 'LIVE_VALID' };
  }

  const simBackupDir = path.join(backupDir, safeId);
  if (!fs.existsSync(simBackupDir)) {
    return { simId, restored: false, reason: 'NO_VALID_BACKUP' };
  }

  const checksum = validateSnapshotSha256(simBackupDir);
  if (!checksum.valid) {
    return { simId, restored: false, reason: 'NO_VALID_BACKUP' };
  }

  try {
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.cpSync(simBackupDir, sessionDir, { recursive: true, force: true });
    return { simId, restored: true, reason: 'RESTORED_FROM_VAULT', sourceDir: simBackupDir };
  } catch {
    return { simId, restored: false, reason: 'RESTORE_FAILED', sourceDir: simBackupDir };
  }
}
