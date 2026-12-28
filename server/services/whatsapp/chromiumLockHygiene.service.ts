/**
 * chromiumLockHygiene.fp.ts — Scoped Chromium lockfile cleanup, dead-PID checks,
 * Windows EPERM/EBUSY retries, LevelDB LOCK removal, and cache/Crashpad trimming.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP / scoped IO)
 */
import { CHROMIUM_LOCK_TIMINGS } from './chromiumLockHygiene.constants.js';

import fs from 'node:fs/promises';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import { toSessionDir } from './sessionIdCodec.fp.js';

const log = createLogger('chromiumLockHygiene');

export const CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'lockfile',
  'DevToolsActivePort',
] as const;

export const TRANSIENT_CACHE_DIRS = [
  'Cache',
  'Code Cache',
  'GPUCache',
  'Crashpad',
  'DawnCache',
  'ShaderCache',
] as const;

export const BLOATED_CACHE_SUBDIRS = [
  path.join('Default', 'Service Worker', 'CacheStorage'),
  path.join('Default', 'Code Cache'),
] as const;

export const DEFAULT_MAX_CACHE_BYTES = 150 * 1024 * 1024;

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

export interface ScopedLockCleanupResult {
  sessionDir: string;
  removedLocks: string[];
  trimmedCaches: string[];
  skippedActivePid: number | null;
  errors: string[];
}

export function buildSessionLockPaths(authRoot: string, sessionId: string): string[] {
  const sessionDir = toSessionDir(authRoot, sessionId);
  return CHROMIUM_LOCK_FILES.map((file) => path.join(sessionDir, file));
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return code === 'EPERM';
  }
}

export async function readScopedLockPid(sessionDir: string): Promise<number | null> {
  const lockPath = path.join(sessionDir, 'SingletonLock');
  try {
    const target = await fs.readlink(lockPath);
    const match = target.match(/-(\d+)$/);
    if (match) return Number(match[1]);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') return null;
    // Not a symlink (e.g. EINVAL on Windows); try reading plain text PID if present
    if (code !== 'EINVAL' && code !== 'ENOTSUP') {
      log.warn('readlink failed for SingletonLock', { lockPath, err });
    }
  }
  try {
    const raw = await fs.readFile(lockPath, 'utf8');
    const parsed = Number(raw.trim());
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') {
      log.warn('readFile failed for SingletonLock', { lockPath, err });
    }
    return null;
  }
}

async function unlinkWithRetry(
  filePath: string,
  maxRetries = 3,
  delayMs = CHROMIUM_LOCK_TIMINGS.DEFAULT_UNLINK_RETRY_DELAY_MS,
): Promise<boolean> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await fs.unlink(filePath);
      return true;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return false;
      if (code && RETRYABLE_FS_CODES.has(code) && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, delayMs * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  return false;
}

async function findLevelDbLocks(dir: string, out: string[], depth = 0): Promise<void> {
  if (depth > 4) return;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    log.warn('readdir failed in findLevelDbLocks', { dir, err });
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === 'LOCK') {
      out.push(full);
    } else if (entry.isDirectory() && !TRANSIENT_CACHE_DIRS.includes(entry.name as never)) {
      await findLevelDbLocks(full, out, depth + 1);
    }
  }
}

export async function getDirSizeBytes(dirPath: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    log.warn('readdir failed in getDirSizeBytes', { dirPath, err });
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isFile()) {
      try {
        const st = await fs.stat(full);
        total += st.size;
      } catch (err) {
        // ignore vanished file
        log.warn('stat failed for vanished file in getDirSizeBytes', { full, err });
      }
    } else if (entry.isDirectory()) {
      total += await getDirSizeBytes(full);
    }
  }
  return total;
}

/**
 * Kills any orphaned Chromium/Chrome process whose command line references
 * the given `session-<sessionId>` userDataDir so fresh pairing/boot never
 * hits `SESSION_CONFLICT` ("The browser is already running").
 */
export async function killOrphanedSessionBrowser(sessionId: string): Promise<void> {
  const folderToken = `session-${sessionId.replace(/^session-/, '')}`;
  try {
    if (process.platform === 'win32') {
      const psScript = `Get-CimInstance Win32_Process -Filter "Name like '%chrome%'" | Where-Object { $_.CommandLine -like '*${folderToken}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
        timeout: CHROMIUM_LOCK_TIMINGS.PROCESS_KILL_TIMEOUT_MS,
      });
    } else {
      await execFileAsync('pkill', ['-f', folderToken], { timeout: CHROMIUM_LOCK_TIMINGS.PROCESS_KILL_TIMEOUT_MS });
    }
  } catch {
    // No matching process or already exited
  }
}

export async function cleanScopedSessionLocks(
  authRoot: string,
  sessionId: string,
  options: {
    trimCaches?: boolean;
    forceCachePurge?: boolean;
    maxCacheBytes?: number;
    pidAliveCheck?: (pid: number) => boolean;
  } = {},
): Promise<ScopedLockCleanupResult> {
  const sessionDir = toSessionDir(authRoot, sessionId);
  const removedLocks: string[] = [];
  const trimmedCaches: string[] = [];
  const errors: string[] = [];
  const checkPid = options.pidAliveCheck ?? isPidAlive;

  const activePid = await readScopedLockPid(sessionDir);
  if (activePid !== null && checkPid(activePid)) {
    return { sessionDir, removedLocks, trimmedCaches, skippedActivePid: activePid, errors };
  }

  for (const lockName of CHROMIUM_LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockName);
    try {
      if (await unlinkWithRetry(lockPath)) removedLocks.push(lockName);
    } catch (err: unknown) {
      errors.push(`unlink(${lockName}): ${(err as Error).message}`);
    }
  }

  const levelDbLocks: string[] = [];
  await findLevelDbLocks(sessionDir, levelDbLocks);
  for (const lockPath of levelDbLocks) {
    try {
      if (await unlinkWithRetry(lockPath)) {
        removedLocks.push(path.relative(sessionDir, lockPath).split(path.sep).join('/'));
      }
    } catch (err: unknown) {
      errors.push(`unlink(${path.basename(lockPath)}): ${(err as Error).message}`);
    }
  }

  if (options.trimCaches) {
    for (const cacheName of TRANSIENT_CACHE_DIRS) {
      const cachePath = path.join(sessionDir, 'Default', cacheName);
      try {
        await fs.rm(cachePath, { recursive: true, force: true });
        trimmedCaches.push(cacheName);
      } catch (err: unknown) {
        errors.push(`trim(${cacheName}): ${(err as Error).message}`);
      }
    }
  }

  const maxBytes = options.maxCacheBytes ?? DEFAULT_MAX_CACHE_BYTES;
  for (const relSubdir of BLOATED_CACHE_SUBDIRS) {
    const targetPath = path.join(sessionDir, relSubdir);
    try {
      const shouldPurge = options.forceCachePurge || (await getDirSizeBytes(targetPath)) > maxBytes;
      if (shouldPurge) {
        await fs.rm(targetPath, { recursive: true, force: true });
        trimmedCaches.push(relSubdir.split(path.sep).join('/'));
      }
    } catch (err: unknown) {
      errors.push(`purge(${relSubdir}): ${(err as Error).message}`);
    }
  }

  return { sessionDir, removedLocks, trimmedCaches, skippedActivePid: null, errors };
}

import fsPromises from 'node:fs/promises';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import {
  normalizeSessionFolderName,
  type ChromiumLockCleanupResult,
} from './chromiumLockHygiene.fp.js';
import { maskSessionIdForLog } from './sessionIdCodec.fp.js';

const execFileAsync = promisify(execFileCb);
const MAX_UNLINK_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 250;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function unlinkWithBackoff(targetPath: string): Promise<'removed' | 'missing' | string> {
  for (let attempt = 1; attempt <= MAX_UNLINK_ATTEMPTS; attempt += 1) {
    try {
      await fsPromises.unlink(targetPath);
      return 'removed';
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return 'missing';
      if ((code === 'EPERM' || code === 'EBUSY') && attempt < MAX_UNLINK_ATTEMPTS) {
        await sleepMs(RETRY_BACKOFF_MS * attempt);
        continue;
      }
      return err instanceof Error ? err.message : String(err);
    }
  }
  return 'unlink_exhausted';
}

export async function killZombieChromeForSession(folderName: string): Promise<number[]> {
  const killed: number[] = [];
  if (process.platform === 'win32') {
    try {
      const psScript = [
        `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='chromium.exe' OR Name='chrome-headless-shell.exe'"`,
        `| Where-Object { $_.CommandLine -like '*${folderName.replace(/'/g, "''")}*' }`,
        `| ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }`,
      ].join(' ');
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psScript], {
        timeout: CHROMIUM_LOCK_TIMINGS.PROCESS_KILL_TIMEOUT_MS,
      });
      for (const line of stdout.split(/\r?\n/)) {
        const pid = Number.parseInt(line.trim(), 10);
        if (Number.isFinite(pid) && pid > 0) killed.push(pid);
      }
    } catch {
      // Best-effort zombie reaper; ignore if no matching processes or WMI unavailable
    }
  } else {
    try {
      await execFileAsync('pkill', ['-f', `--user-data-dir=.*${folderName}`], { timeout: CHROMIUM_LOCK_TIMINGS.UNIX_PKILL_TIMEOUT_MS });
    } catch {
      // pkill exits 1 when no processes match
    }
  }
  return killed;
}

export async function cleanStaleChromiumLocks(
  authDir: string,
  sessionId: string,
): Promise<ChromiumLockCleanupResult> {
  const folderName = normalizeSessionFolderName(sessionId);
  const sessionDir = path.join(authDir, folderName);
  const maskedSessionId = maskSessionIdForLog(sessionId);

  const killedPids = await killZombieChromeForSession(folderName);
  const removedLocks: string[] = [];
  const errors: string[] = [];

  for (const lockFile of CHROMIUM_LOCK_FILES) {
    const lockPath = path.join(sessionDir, lockFile);
    const outcome = await unlinkWithBackoff(lockPath);
    if (outcome === 'removed') {
      removedLocks.push(lockFile);
    } else if (outcome !== 'missing') {
      errors.push(`${lockFile}: ${outcome}`);
    }
  }

  if (removedLocks.length > 0 || killedPids.length > 0 || errors.length > 0) {
    log.info('Chromium lock hygiene completed', {
      sessionId: maskedSessionId,
      removedLocks,
      killedPids,
      errors,
    });
  }

  return {
    ok: errors.length === 0,
    sessionDir,
    maskedSessionId,
    removedLocks,
    killedPids,
    errors,
  };
}
