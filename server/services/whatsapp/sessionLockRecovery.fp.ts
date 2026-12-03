import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_LOCK_THRESHOLD_MS = 30 * 60 * 1000;

export const CHROMIUM_LOCK_FILES = new Set<string>([
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'lockfile',
]);

export interface SessionLockEntry {
  readonly sessionName: string;
  readonly fileName: string;
  readonly filePath: string;
  readonly mtimeMs: number;
  readonly ageMs: number;
  readonly stale: boolean;
}

export interface SessionLockError {
  readonly filePath: string;
  readonly message: string;
}

export interface SessionLockFsAdapter {
  existsSync(targetPath: string): boolean;
  readdirSync(dirPath: string): string[];
  isDirectorySync(targetPath: string): boolean;
  statMtimeMsSync(targetPath: string): number;
  unlinkSync(targetPath: string): void;
}

export interface SessionLockScanOptions {
  readonly thresholdMs?: number;
  readonly nowMs?: number;
  readonly fsAdapter?: SessionLockFsAdapter;
}

export interface SessionLockCleanOptions extends SessionLockScanOptions {
  readonly dryRun?: boolean;
}

export interface SessionLockScanResult {
  readonly sessionsDir: string;
  readonly exists: boolean;
  readonly thresholdMs: number;
  readonly scannedAtMs: number;
  readonly locks: readonly SessionLockEntry[];
  readonly staleLocks: readonly SessionLockEntry[];
  readonly activeLocks: readonly SessionLockEntry[];
  readonly errors: readonly SessionLockError[];
}

export interface SessionLockCleanResult extends SessionLockScanResult {
  readonly dryRun: boolean;
  readonly removedPaths: readonly string[];
  readonly skippedPaths: readonly string[];
}

export const defaultSessionLockFsAdapter: SessionLockFsAdapter = {
  existsSync: (targetPath: any) => fs.existsSync(targetPath),
  readdirSync: (dirPath: any) => fs.readdirSync(dirPath),
  isDirectorySync: (targetPath: any) => fs.statSync(targetPath).isDirectory(),
  statMtimeMsSync: (targetPath: any) => fs.statSync(targetPath).mtimeMs,
  unlinkSync: (targetPath: any) => fs.unlinkSync(targetPath),
};

export function isLockFileName(fileName: string): boolean {
  return CHROMIUM_LOCK_FILES.has(fileName);
}

export function isStaleLock(
  mtimeMs: number,
  nowMs: number,
  thresholdMs: number = DEFAULT_LOCK_THRESHOLD_MS,
): boolean {
  if (!Number.isFinite(mtimeMs) || !Number.isFinite(nowMs) || !Number.isFinite(thresholdMs)) {
    return false;
  }
  return Math.max(0, nowMs - mtimeMs) >= Math.max(0, thresholdMs);
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function scanSessionLocks(
  sessionsDir: string,
  options: SessionLockScanOptions = {},
): SessionLockScanResult {
  const thresholdMs = options.thresholdMs ?? DEFAULT_LOCK_THRESHOLD_MS;
  const scannedAtMs = options.nowMs ?? Date.now();
  const adapter = options.fsAdapter ?? defaultSessionLockFsAdapter;

  if (!adapter.existsSync(sessionsDir)) {
    return {
      sessionsDir,
      exists: false,
      thresholdMs,
      scannedAtMs,
      locks: [],
      staleLocks: [],
      activeLocks: [],
      errors: [],
    };
  }

  const locks: SessionLockEntry[] = [];
  const errors: SessionLockError[] = [];

  let entries: string[] = [];
  try {
    entries = adapter.readdirSync(sessionsDir);
  } catch (err: any) {
    errors.push({ filePath: sessionsDir, message: toErrorMessage(err) });
    return {
      sessionsDir,
      exists: true,
      thresholdMs,
      scannedAtMs,
      locks,
      staleLocks: [],
      activeLocks: [],
      errors,
    };
  }

  for (const entry of entries) {
    const entryPath = path.join(sessionsDir, entry);
    let isDir = false;
    try {
      isDir = adapter.isDirectorySync(entryPath);
    } catch (err: any) {
      errors.push({ filePath: entryPath, message: toErrorMessage(err) });
      continue;
    }

    if (isDir) {
      let subEntries: string[] = [];
      try {
        subEntries = adapter.readdirSync(entryPath);
      } catch (err: any) {
        errors.push({ filePath: entryPath, message: toErrorMessage(err) });
        continue;
      }

      for (const subEntry of subEntries) {
        if (!isLockFileName(subEntry)) continue;
        const lockPath = path.join(entryPath, subEntry);
        try {
          const mtimeMs = adapter.statMtimeMsSync(lockPath);
          const ageMs = Math.max(0, scannedAtMs - mtimeMs);
          const stale = isStaleLock(mtimeMs, scannedAtMs, thresholdMs);
          locks.push({
            sessionName: entry,
            fileName: subEntry,
            filePath: lockPath,
            mtimeMs,
            ageMs,
            stale,
          });
        } catch (err: any) {
          errors.push({ filePath: lockPath, message: toErrorMessage(err) });
        }
      }
    } else if (isLockFileName(entry)) {
      try {
        const mtimeMs = adapter.statMtimeMsSync(entryPath);
        const ageMs = Math.max(0, scannedAtMs - mtimeMs);
        const stale = isStaleLock(mtimeMs, scannedAtMs, thresholdMs);
        locks.push({
          sessionName: path.basename(sessionsDir),
          fileName: entry,
          filePath: entryPath,
          mtimeMs,
          ageMs,
          stale,
        });
      } catch (err: any) {
        errors.push({ filePath: entryPath, message: toErrorMessage(err) });
      }
    }
  }

  return {
    sessionsDir,
    exists: true,
    thresholdMs,
    scannedAtMs,
    locks,
    staleLocks: locks.filter((lock: any) => lock.stale),
    activeLocks: locks.filter((lock: any) => !lock.stale),
    errors,
  };
}

export function cleanStaleSessionLocks(
  sessionsDir: string,
  options: SessionLockCleanOptions = {},
): SessionLockCleanResult {
  const dryRun = options.dryRun ?? false;
  const adapter = options.fsAdapter ?? defaultSessionLockFsAdapter;
  const scan = scanSessionLocks(sessionsDir, options);

  const removedPaths: string[] = [];
  const skippedPaths: string[] = [];
  const errors: SessionLockError[] = [...scan.errors];

  for (const lock of scan.staleLocks) {
    if (dryRun) {
      skippedPaths.push(lock.filePath);
      continue;
    }
    try {
      adapter.unlinkSync(lock.filePath);
      removedPaths.push(lock.filePath);
    } catch (err: any) {
      errors.push({ filePath: lock.filePath, message: toErrorMessage(err) });
    }
  }

  for (const lock of scan.activeLocks) {
    skippedPaths.push(lock.filePath);
  }

  return {
    ...scan,
    errors,
    dryRun,
    removedPaths,
    skippedPaths,
  };
}
