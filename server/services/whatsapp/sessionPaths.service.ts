/**
 * sessionPaths.fp.ts — Single canonical source of truth for WhatsApp session directories.
 * Preserves canonical `.wwebjs_auth/session-<phoneDigits>` and `UNDER_REVIEW` folders in `.wwebjs_auth`,
 * while migrating legacy stray `.wwebjs_auth/session-*` folders into `.linda-sessions*`.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { CANONICAL_PHONE_SESSION_REGEX } from './fleet/fleetRoles.constants.js';
import { isReservedUnderReviewDigits } from './fleet/fleetCanonicalIndex.fp.js';
import { normalizeFleetDiskSessionId } from './sessionIdCodec.fp.js';

import { FLEET_AUTH_DIR, FLEET_BACKUP_DIR } from './fleet.constants.js';

export const SESSION_ROOT_DIR = FLEET_AUTH_DIR;
export const BACKUP_ROOT_DIR = FLEET_BACKUP_DIR;
export const QUARANTINE_ROOT_DIR = '.linda-sessions-quarantine';
export const RETIRED_ROOT_DIR = '.linda-sessions-retired';
export const LEGACY_WWEBJS_DIR = '.wwebjs_auth';
export const LEGACY_WWEBJS_BACKUP_DIR = '.wwebjs_auth_backups';

export interface SessionRootPaths {
  readonly baseDir: string;
  readonly sessionRoot: string;
  readonly backupRoot: string;
  readonly quarantineRoot: string;
  readonly retiredRoot: string;
}

/**
 * Resolves the canonical `.linda-sessions*` root directories relative to `baseDir` (defaults to `process.cwd()`).
 */
export function resolveSessionRoots(baseDir: string = process.cwd()): SessionRootPaths {
  const resolvedBase = path.resolve(baseDir);
  const canonicalAuthRoot = process.env.WWEBJS_AUTH_ROOT
    ? path.resolve(process.env.WWEBJS_AUTH_ROOT)
    : path.join(resolvedBase, SESSION_ROOT_DIR);
  return {
    baseDir: resolvedBase,
    sessionRoot: canonicalAuthRoot,
    backupRoot: path.join(resolvedBase, BACKUP_ROOT_DIR),
    quarantineRoot: path.join(resolvedBase, QUARANTINE_ROOT_DIR),
    retiredRoot: path.join(resolvedBase, RETIRED_ROOT_DIR),
  };
}

/**
 * Resolves a single SIM's active session folder: `<baseDir>/.linda-sessions/<canonicalFolderName>`.
 */
export function resolveSessionFolder(canonicalFolderName: string, baseDir?: string): string {
  const { sessionRoot } = resolveSessionRoots(baseDir);
  const normalized = normalizeFleetDiskSessionId(canonicalFolderName);
  return path.join(sessionRoot, sanitizeFolderName(normalized));
}

/**
 * Resolves a single SIM's backup folder: `<baseDir>/.linda-sessions-backups/<canonicalFolderName>`.
 */
export function resolveBackupFolder(canonicalFolderName: string, baseDir?: string): string {
  const { backupRoot } = resolveSessionRoots(baseDir);
  const normalized = normalizeFleetDiskSessionId(canonicalFolderName);
  return path.join(backupRoot, sanitizeFolderName(normalized));
}

/**
 * Resolves a single SIM's quarantine folder: `<baseDir>/.linda-sessions-quarantine/<canonicalFolderName>-<ts>`.
 */
export function resolveQuarantineFolder(
  canonicalFolderName: string,
  timestamp: number = Date.now(),
  baseDir?: string,
): string {
  const { quarantineRoot } = resolveSessionRoots(baseDir);
  const normalized = normalizeFleetDiskSessionId(canonicalFolderName);
  return path.join(quarantineRoot, `${sanitizeFolderName(normalized)}-${timestamp}`);
}

/**
 * Resolves a single SIM's retired folder: `<baseDir>/.linda-sessions-retired/<canonicalFolderName>-<ts>`.
 */
export function resolveRetiredFolder(
  canonicalFolderName: string,
  timestamp: number = Date.now(),
  baseDir?: string,
): string {
  const { retiredRoot } = resolveSessionRoots(baseDir);
  return path.join(retiredRoot, `${sanitizeFolderName(canonicalFolderName)}-${timestamp}`);
}

function sanitizeFolderName(name: string): string {
  const cleaned = name.trim().replace(/[\\/]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(`Invalid canonical folder name: "${name}"`);
  }
  return cleaned;
}

export interface LegacyMigrationResult {
  readonly migratedSessions: readonly string[];
  readonly retiredDuplicates: readonly string[];
}

function isProtectedWwebjsDir(entryName: string): boolean {
  if (CANONICAL_PHONE_SESSION_REGEX.test(entryName)) {
    return true;
  }
  const suffix = entryName.startsWith('session-') ? entryName.slice('session-'.length) : entryName;
  return isReservedUnderReviewDigits(suffix);
}

/**
 * Auto-migrates stray legacy `.wwebjs_auth/session-*` folders into `.linda-sessions/` on boot.
 * Canonical `.wwebjs_auth/session-<phoneDigits>` and `UNDER_REVIEW` folders remain authoritative in `.wwebjs_auth`.
 * If the target folder already exists in `.linda-sessions/`, the stray folder is moved to `.linda-sessions-retired/`.
 */
export function migrateLegacyWwebjsAuthDirs(baseDir: string = process.cwd()): LegacyMigrationResult {
  const roots = resolveSessionRoots(baseDir);
  const legacyAuth = path.join(roots.baseDir, LEGACY_WWEBJS_DIR);
  const migratedSessions: string[] = [];
  const retiredDuplicates: string[] = [];

  if (!fs.existsSync(legacyAuth)) {
    return { migratedSessions, retiredDuplicates };
  }

  fs.mkdirSync(roots.sessionRoot, { recursive: true });
  fs.mkdirSync(roots.retiredRoot, { recursive: true });

  const entries = fs.readdirSync(legacyAuth, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('session-')) {
      continue;
    }
    if (isProtectedWwebjsDir(entry.name)) {
      continue;
    }
    const src = path.join(legacyAuth, entry.name);
    const dest = path.join(roots.sessionRoot, entry.name);
    if (!fs.existsSync(dest)) {
      fs.renameSync(src, dest);
      migratedSessions.push(entry.name);
    } else {
      const retiredDest = resolveRetiredFolder(entry.name, Date.now(), roots.baseDir);
      fs.renameSync(src, retiredDest);
      retiredDuplicates.push(entry.name);
    }
  }

  return { migratedSessions, retiredDuplicates };
}
