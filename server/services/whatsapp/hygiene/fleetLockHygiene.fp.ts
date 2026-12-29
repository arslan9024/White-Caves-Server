import path from 'node:path';

/**
 * Pure FP helpers for Chromium lockfile hygiene, Windows PID cmdline matching,
 * and canonical .wwebjs_auth path resolution.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | Windows Process Safety
 */

export const CANONICAL_AUTH_ROOT_DIR = '.wwebjs_auth';

export const STALE_LOCK_RELATIVE_PATHS: readonly string[] = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'Lockfile',
  'LOCK',
  'DevToolsActivePort',
  path.join('Crashpad', 'pending'),
  path.join('Default', 'LOCK'),
];

export interface ProcessCmdlineEntry {
  readonly pid: number;
  readonly commandLine: string;
}

/**
 * Resolves the canonical `.wwebjs_auth` session directory, preventing split-brain fallbacks.
 */
export function resolveCanonicalSessionDir(
  workspaceRoot: string,
  phoneDigits: string
): string {
  const sanitized = phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '');
  const folderName = sanitized.startsWith('session-') ? sanitized : `session-${sanitized}`;
  return path.resolve(workspaceRoot, CANONICAL_AUTH_ROOT_DIR, folderName);
}

/**
 * Builds the full list of lockfile/artifact paths to strip for a session directory.
 */
export function buildSessionLockPaths(sessionDir: string): string[] {
  return STALE_LOCK_RELATIVE_PATHS.map((rel) => path.join(sessionDir, rel));
}

/**
 * Strictly matches Chromium/Chrome command lines belonging to `.wwebjs_auth` or `session-<phoneDigits>`.
 * Never matches arbitrary `chrome.exe` processes.
 */
export function isOrphanChromiumCmdlineForSession(
  commandLine: string,
  sessionDirOrPhoneDigits: string
): boolean {
  if (!commandLine || !sessionDirOrPhoneDigits) return false;
  const lowerCmd = commandLine.toLowerCase();
  const isBrowser =
    lowerCmd.includes('chrome.exe') ||
    lowerCmd.includes('chromium') ||
    lowerCmd.includes('headless_shell');
  if (!isBrowser) return false;

  const normTarget = sessionDirOrPhoneDigits.toLowerCase().replace(/\\/g, '/');
  const normCmd = lowerCmd.replace(/\\/g, '/');
  const hasAuthRoot = normCmd.includes('.wwebjs_auth');
  const hasSessionToken = normCmd.includes(normTarget) || normCmd.includes(`session-${normTarget}`);

  return hasAuthRoot && hasSessionToken;
}

/**
 * Filters a list of OS process entries to only those safe to terminate for the given session.
 */
export function filterOrphanChromiumPids(
  entries: readonly ProcessCmdlineEntry[],
  sessionDirOrPhoneDigits: string
): number[] {
  return entries
    .filter((e) => Number.isInteger(e.pid) && e.pid > 0 && isOrphanChromiumCmdlineForSession(e.commandLine, sessionDirOrPhoneDigits))
    .map((e) => e.pid);
}

/**
 * Computes dynamic stagger delay (ms) based on host CPU load and free memory ratio.
 */
export function computeDynamicStaggerDelayMs(
  baseDelayMs: number,
  freeMemRatio: number,
  cpuLoadRatio: number
): number {
  const memPressure = freeMemRatio < 0.2 ? 1.75 : freeMemRatio < 0.35 ? 1.3 : 1.0;
  const cpuPressure = cpuLoadRatio > 0.85 ? 1.6 : cpuLoadRatio > 0.65 ? 1.25 : 1.0;
  return Math.round(baseDelayMs * Math.max(memPressure, cpuPressure));
}
