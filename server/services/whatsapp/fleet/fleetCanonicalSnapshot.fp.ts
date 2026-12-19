/**
 * fleetCanonicalSnapshot.fp.ts — Pure FP / injectable-root helpers for atomic
 * `.tar.gz` + `.tar.gz.sha256` canonical SIM snapshots, SHA-256 verification before
 * extraction, `.quarantine/` isolation on mismatch, and `UNDER_REVIEW` read-only protection.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | TURING-HARDWARE-FAILFAST-020
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
} from './fleetRoles.constants.js';
import { resolveCanonicalSimPaths } from './fleetCanonicalIndex.fp.js';

const SNAPSHOT_LOCK_NAMES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
  'LOCK',
] as const;

const TAR_EXCLUDE_ARGS = [
  '--exclude=Singleton*',
  '--exclude=LOCK',
  '--exclude=Cache',
  '--exclude=Code Cache',
  '--exclude=GPUCache',
] as const;

export interface CreateCanonicalSnapshotParams {
  readonly simIndex: number | string;
  readonly authRoot?: string;
  readonly backupsRoot?: string;
  readonly isUnderReview?: boolean;
}

export interface CreateCanonicalSnapshotResult {
  readonly ok: boolean;
  readonly skipped: boolean;
  readonly reason: string;
  readonly simIndex: number;
  readonly simId: string;
  readonly sessionId: string;
  readonly archivePath: string;
  readonly sha256Path: string;
  readonly sha256: string | null;
}

export type CanonicalRestoreStatus =
  | 'RESTORED'
  | 'SKIPPED_UNDER_REVIEW'
  | 'MISSING_ARCHIVE'
  | 'QUARANTINED';

export interface CanonicalRecoveryHookEvent {
  readonly simId: string;
  readonly tier: 'RECOVERED' | 'FAILED';
  readonly detail: string;
}

export interface VerifyRestoreCanonicalSnapshotParams {
  readonly simIndex: number | string;
  readonly authRoot?: string;
  readonly backupsRoot?: string;
  readonly isUnderReview?: boolean;
  readonly nowMs?: number;
  readonly onRecoveryEvent?: (event: CanonicalRecoveryHookEvent) => void;
}

export interface VerifyRestoreCanonicalSnapshotResult {
  readonly status: CanonicalRestoreStatus;
  readonly restored: boolean;
  readonly simIndex: number;
  readonly simId: string;
  readonly authDir?: string;
  readonly sha256?: string;
  readonly removedLocks?: readonly string[];
  readonly quarantinePath?: string;
  readonly quarantineMetaPath?: string;
  readonly reason?: string;
  readonly expectedSha256?: string | null;
  readonly actualSha256?: string;
}

export function computeFileSha256(filePath: string): string {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

export function formatSha256Sidecar(sha256Hex: string, archiveFileName: string): string {
  return `${sha256Hex.toLowerCase()}  ${archiveFileName}\n`;
}

export function parseSha256DigestFile(content: string): string | null {
  const firstLine = String(content ?? '').split(/\r?\n/)[0]?.trim() ?? '';
  const match = firstLine.match(/^([a-f0-9]{64})(?:\s+.*)?$/i);
  return match ? match[1].toLowerCase() : null;
}

export function stripStaleLocksInSessionDir(sessionDir: string): string[] {
  const removed: string[] = [];
  if (!sessionDir || !fs.existsSync(sessionDir)) return removed;

  const dirs = [sessionDir, path.join(sessionDir, 'Default')];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const lockName of SNAPSHOT_LOCK_NAMES) {
      const target = path.join(dir, lockName);
      try {
        fs.lstatSync(target);
        fs.rmSync(target, { force: true });
        removed.push(dir === sessionDir ? lockName : `Default/${lockName}`);
      } catch {
        // Lock not present or already removed
      }
    }
  }
  return removed;
}

export function validateCanonicalSessionDir(sessionDir: string): {
  readonly valid: boolean;
  readonly reason?: string;
} {
  if (!sessionDir || !fs.existsSync(sessionDir)) {
    return { valid: false, reason: 'SESSION_DIR_MISSING' };
  }
  let stats: fs.Stats;
  try {
    stats = fs.statSync(sessionDir);
  } catch {
    return { valid: false, reason: 'SESSION_DIR_UNREADABLE' };
  }
  if (!stats.isDirectory()) {
    return { valid: false, reason: 'SESSION_DIR_NOT_DIRECTORY' };
  }
  const entries = fs
    .readdirSync(sessionDir)
    .filter((name) => !SNAPSHOT_LOCK_NAMES.includes(name as (typeof SNAPSHOT_LOCK_NAMES)[number]));
  if (entries.length === 0) {
    return { valid: false, reason: 'SESSION_DIR_EMPTY' };
  }
  return { valid: true };
}

export function createCanonicalSimSnapshot(
  params: CreateCanonicalSnapshotParams,
): CreateCanonicalSnapshotResult {
  const authRoot = path.resolve(params.authRoot ?? CANONICAL_AUTH_ROOT_DIR);
  const backupsRoot = path.resolve(params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR);
  const paths = resolveCanonicalSimPaths({
    simIndexOrId: params.simIndex,
    authRoot,
    backupsRoot,
  });

  if (params.isUnderReview) {
    return {
      ok: false,
      skipped: true,
      reason: 'UNDER_REVIEW_READ_ONLY',
      simIndex: paths.simIndex,
      simId: paths.simId,
      sessionId: paths.sessionId,
      archivePath: paths.archivePath,
      sha256Path: paths.sha256Path,
      sha256: null,
    };
  }

  const integrity = validateCanonicalSessionDir(paths.authDir);
  if (!integrity.valid) {
    return {
      ok: false,
      skipped: false,
      reason: integrity.reason ?? 'SESSION_DIR_INVALID',
      simIndex: paths.simIndex,
      simId: paths.simId,
      sessionId: paths.sessionId,
      archivePath: paths.archivePath,
      sha256Path: paths.sha256Path,
      sha256: null,
    };
  }

  fs.mkdirSync(path.dirname(paths.archivePath), { recursive: true });
  const archiveTmpPath = `${paths.archivePath}.tmp`;
  const sha256TmpPath = `${paths.sha256Path}.tmp`;

  try {
    execFileSync(
      'tar',
      [...TAR_EXCLUDE_ARGS, '-czf', archiveTmpPath, '-C', authRoot, paths.sessionId],
      { stdio: 'pipe' },
    );
    const sha256 = computeFileSha256(archiveTmpPath);
    fs.writeFileSync(sha256TmpPath, formatSha256Sidecar(sha256, paths.archiveFileName), 'utf8');
    fs.renameSync(archiveTmpPath, paths.archivePath);
    fs.renameSync(sha256TmpPath, paths.sha256Path);

    return {
      ok: true,
      skipped: false,
      reason: 'SNAPSHOT_CREATED',
      simIndex: paths.simIndex,
      simId: paths.simId,
      sessionId: paths.sessionId,
      archivePath: paths.archivePath,
      sha256Path: paths.sha256Path,
      sha256,
    };
  } catch (err) {
    for (const tmp of [archiveTmpPath, sha256TmpPath]) {
      if (fs.existsSync(tmp)) {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {
          // Best-effort cleanup
        }
      }
    }
    const reason = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      skipped: false,
      reason: `SNAPSHOT_ERROR:${reason}`,
      simIndex: paths.simIndex,
      simId: paths.simId,
      sessionId: paths.sessionId,
      archivePath: paths.archivePath,
      sha256Path: paths.sha256Path,
      sha256: null,
    };
  }
}

function quarantineMismatchedArchive(params: {
  paths: ReturnType<typeof resolveCanonicalSimPaths>;
  reason: string;
  expectedSha256: string | null;
  actualSha256: string;
  nowMs: number;
  onRecoveryEvent?: (event: CanonicalRecoveryHookEvent) => void;
}): VerifyRestoreCanonicalSnapshotResult {
  const { paths, reason, expectedSha256, actualSha256, nowMs, onRecoveryEvent } = params;
  fs.mkdirSync(paths.quarantineDir, { recursive: true });
  fs.renameSync(paths.archivePath, paths.quarantineArchivePath);
  if (fs.existsSync(paths.sha256Path)) {
    fs.renameSync(paths.sha256Path, paths.quarantineSha256Path);
  }
  const meta = {
    simIndex: paths.simIndex,
    simId: paths.simId,
    reason,
    expectedSha256,
    actualSha256,
    quarantinedAt: new Date(nowMs).toISOString(),
  };
  fs.writeFileSync(paths.quarantineMetaPath, JSON.stringify(meta, null, 2), 'utf8');

  onRecoveryEvent?.({
    simId: paths.simId,
    tier: 'FAILED',
    detail: 'SHA256_MISMATCH_QUARANTINED',
  });

  return {
    status: 'QUARANTINED',
    restored: false,
    simIndex: paths.simIndex,
    simId: paths.simId,
    quarantinePath: paths.quarantineArchivePath,
    quarantineMetaPath: paths.quarantineMetaPath,
    reason,
    expectedSha256,
    actualSha256,
  };
}

export function verifyAndRestoreCanonicalSimSnapshot(
  params: VerifyRestoreCanonicalSnapshotParams,
): VerifyRestoreCanonicalSnapshotResult {
  const authRoot = path.resolve(params.authRoot ?? CANONICAL_AUTH_ROOT_DIR);
  const backupsRoot = path.resolve(params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR);
  const nowMs = params.nowMs ?? Date.now();
  const paths = resolveCanonicalSimPaths({
    simIndexOrId: params.simIndex,
    authRoot,
    backupsRoot,
    timestamp: nowMs,
  });

  if (params.isUnderReview) {
    return {
      status: 'SKIPPED_UNDER_REVIEW',
      restored: false,
      simIndex: paths.simIndex,
      simId: paths.simId,
      reason: 'UNDER_REVIEW_READ_ONLY',
    };
  }

  if (!fs.existsSync(paths.archivePath)) {
    return {
      status: 'MISSING_ARCHIVE',
      restored: false,
      simIndex: paths.simIndex,
      simId: paths.simId,
      reason: 'MISSING_ARCHIVE',
    };
  }

  const actualSha256 = computeFileSha256(paths.archivePath);
  if (!fs.existsSync(paths.sha256Path)) {
    return quarantineMismatchedArchive({
      paths,
      reason: 'MISSING_SHA256_SIDECAR',
      expectedSha256: null,
      actualSha256,
      nowMs,
      onRecoveryEvent: params.onRecoveryEvent,
    });
  }

  const expectedSha256 = parseSha256DigestFile(fs.readFileSync(paths.sha256Path, 'utf8'));
  if (!expectedSha256) {
    return quarantineMismatchedArchive({
      paths,
      reason: 'MALFORMED_SHA256_SIDECAR',
      expectedSha256: null,
      actualSha256,
      nowMs,
      onRecoveryEvent: params.onRecoveryEvent,
    });
  }

  if (expectedSha256 !== actualSha256) {
    return quarantineMismatchedArchive({
      paths,
      reason: 'SHA256_MISMATCH',
      expectedSha256,
      actualSha256,
      nowMs,
      onRecoveryEvent: params.onRecoveryEvent,
    });
  }

  fs.mkdirSync(authRoot, { recursive: true });
  execFileSync('tar', ['-xzf', paths.archivePath, '-C', authRoot], { stdio: 'pipe' });
  const removedLocks = stripStaleLocksInSessionDir(paths.authDir);

  params.onRecoveryEvent?.({
    simId: paths.simId,
    tier: 'RECOVERED',
    detail: 'CANONICAL_SNAPSHOT_RESTORED',
  });

  return {
    status: 'RESTORED',
    restored: true,
    simIndex: paths.simIndex,
    simId: paths.simId,
    authDir: paths.authDir,
    sha256: actualSha256,
    removedLocks,
  };
}

export function archiveCanonicalSnapshotToRetired(params: {
  readonly simIndex: number | string;
  readonly backupsRoot?: string;
  readonly nowMs?: number;
  readonly isUnderReview?: boolean;
}): { readonly archived: boolean; readonly retiredArchivePath: string | null } {
  if (params.isUnderReview) {
    return { archived: false, retiredArchivePath: null };
  }
  const backupsRoot = path.resolve(params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR);
  const nowMs = params.nowMs ?? Date.now();
  const paths = resolveCanonicalSimPaths({
    simIndexOrId: params.simIndex,
    backupsRoot,
    timestamp: nowMs,
  });
  if (!fs.existsSync(paths.archivePath) && !fs.existsSync(paths.sha256Path)) {
    return { archived: false, retiredArchivePath: null };
  }
  const retiredDir = path.join(backupsRoot, '.retired');
  fs.mkdirSync(retiredDir, { recursive: true });
  const retiredArchivePath = path.join(retiredDir, `${paths.simId}-${nowMs}.tar.gz`);
  if (fs.existsSync(paths.archivePath)) {
    fs.renameSync(paths.archivePath, retiredArchivePath);
  }
  if (fs.existsSync(paths.sha256Path)) {
    fs.renameSync(paths.sha256Path, `${retiredArchivePath}.sha256`);
  }
  return { archived: true, retiredArchivePath };
}
