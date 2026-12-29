/**
 * fleetCanonicalSnapshot.service.ts — Pure FP / injectable-root helpers for atomic
 * `.tar.gz` + `.tar.gz.sha256` canonical phoneDigits snapshots, SHA-256 verification before
 * extraction, `.quarantine/` isolation on mismatch, and `UNDER_REVIEW` read-only protection.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | TURING-HARDWARE-FAILFAST-020
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CANONICAL_AUTH_ROOT_DIR, CANONICAL_BACKUPS_ROOT_DIR } from './fleetRoles.constants.js';
import {
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  resolveCanonicalSimPaths,
} from './fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from './fleetPolicyRuntime.js';
import { SNAPSHOT_LOCK_NAMES, TAR_EXCLUDE_ARGS } from './fleetCanonicalSnapshot.constants.js';

export interface CreateCanonicalSnapshotParams {
  readonly phoneDigits: string;
  readonly authRoot?: string;
  readonly backupsRoot?: string;
  readonly isUnderReview?: boolean;
}

export interface CreateCanonicalSnapshotResult {
  readonly ok: boolean;
  readonly skipped: boolean;
  readonly reason: string;
  readonly phoneDigits: string;
  readonly sessionId: string;
  readonly archivePath: string;
  readonly sha256Path: string;
  readonly sha256: string | null;
}

export type CanonicalRestoreStatus = 'RESTORED' | 'SKIPPED_UNDER_REVIEW' | 'MISSING_ARCHIVE' | 'QUARANTINED';

export interface CanonicalRecoveryHookEvent {
  readonly phoneDigits: string;
  readonly maskedPhone: string;
  readonly tier: 'RECOVERED' | 'FAILED';
  readonly detail: string;
}

export interface VerifyRestoreCanonicalSnapshotParams {
  readonly phoneDigits: string;
  readonly authRoot?: string;
  readonly backupsRoot?: string;
  readonly isUnderReview?: boolean;
  readonly nowMs?: number;
  readonly onRecoveryEvent?: (event: CanonicalRecoveryHookEvent) => void;
}

export interface VerifyRestoreCanonicalSnapshotResult {
  readonly status: CanonicalRestoreStatus;
  readonly restored: boolean;
  readonly phoneDigits: string;
  readonly maskedPhone: string;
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
  for (const dir of [sessionDir, path.join(sessionDir, 'Default')]) {
    if (!fs.existsSync(dir)) continue;
    for (const lockName of SNAPSHOT_LOCK_NAMES) {
      const target = path.join(dir, lockName);
      try {
        fs.lstatSync(target);
        fs.rmSync(target, { force: true });
        removed.push(dir === sessionDir ? lockName : `Default/${lockName}`);
      } catch {
        // Lock absent
      }
    }
  }
  return removed;
}

export function validateCanonicalSessionDir(sessionDir: string): { readonly valid: boolean; readonly reason?: string } {
  if (!sessionDir || !fs.existsSync(sessionDir)) return { valid: false, reason: 'SESSION_DIR_MISSING' };
  try {
    if (!fs.statSync(sessionDir).isDirectory()) return { valid: false, reason: 'SESSION_DIR_NOT_DIRECTORY' };
  } catch {
    return { valid: false, reason: 'SESSION_DIR_UNREADABLE' };
  }
  const entries = fs
    .readdirSync(sessionDir)
    .filter((name) => !SNAPSHOT_LOCK_NAMES.includes(name as (typeof SNAPSHOT_LOCK_NAMES)[number]));
  return entries.length === 0 ? { valid: false, reason: 'SESSION_DIR_EMPTY' } : { valid: true };
}

export function createCanonicalSimSnapshot(params: CreateCanonicalSnapshotParams): CreateCanonicalSnapshotResult {
  const authRoot = path.resolve(params.authRoot ?? CANONICAL_AUTH_ROOT_DIR);
  const backupsRoot = path.resolve(params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR);
  const paths = resolveCanonicalSimPaths({ phoneDigits: params.phoneDigits, authRoot, backupsRoot });
  const base = {
    phoneDigits: paths.phoneDigits,
    sessionId: paths.sessionId,
    archivePath: paths.archivePath,
    sha256Path: paths.sha256Path,
  };

  if (
    params.isUnderReview ||
    isReservedUnderReviewDigits(paths.phoneDigits) ||
    fleetRolePolicyService.isSimUnderReviewSync(paths.phoneDigits)
  ) {
    return { ...base, ok: false, skipped: true, reason: 'UNDER_REVIEW_READ_ONLY', sha256: null };
  }
  const integrity = validateCanonicalSessionDir(paths.authDir);
  if (!integrity.valid) {
    return { ...base, ok: false, skipped: false, reason: integrity.reason ?? 'SESSION_DIR_INVALID', sha256: null };
  }

  fs.mkdirSync(path.dirname(paths.archivePath), { recursive: true });
  const archiveTmpPath = `${paths.archivePath}.tmp`;
  const sha256TmpPath = `${paths.sha256Path}.tmp`;
  try {
    execFileSync('tar', [...TAR_EXCLUDE_ARGS, '-czf', archiveTmpPath, '-C', authRoot, paths.sessionId], { stdio: 'pipe' });
    const sha256 = computeFileSha256(archiveTmpPath);
    fs.writeFileSync(sha256TmpPath, formatSha256Sidecar(sha256, paths.archiveFileName), 'utf8');
    fs.renameSync(archiveTmpPath, paths.archivePath);
    fs.renameSync(sha256TmpPath, paths.sha256Path);
    return { ...base, ok: true, skipped: false, reason: 'SNAPSHOT_CREATED', sha256 };
  } catch (err) {
    for (const tmp of [archiveTmpPath, sha256TmpPath]) {
      if (fs.existsSync(tmp)) {
        try {
          fs.rmSync(tmp, { force: true });
        } catch {
          /* ignore */
        }
      }
    }
    return {
      ...base,
      ok: false,
      skipped: false,
      reason: `SNAPSHOT_ERROR:${err instanceof Error ? err.message : String(err)}`,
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
  const maskedPhone = maskMsisdnAeg043p(paths.phoneDigits);
  fs.mkdirSync(paths.quarantineDir, { recursive: true });
  fs.renameSync(paths.archivePath, paths.quarantineArchivePath);
  if (fs.existsSync(paths.sha256Path)) {
    fs.renameSync(paths.sha256Path, paths.quarantineSha256Path);
  }
  const meta = {
    phoneDigits: paths.phoneDigits,
    maskedPhone,
    sessionId: paths.sessionId,
    reason,
    expectedSha256,
    actualSha256,
    quarantinedAt: new Date(nowMs).toISOString(),
  };
  fs.writeFileSync(paths.quarantineMetaPath, JSON.stringify(meta, null, 2), 'utf8');
  onRecoveryEvent?.({
    phoneDigits: paths.phoneDigits,
    maskedPhone,
    tier: 'FAILED',
    detail: 'SHA256_MISMATCH_QUARANTINED',
  });
  return {
    status: 'QUARANTINED',
    restored: false,
    phoneDigits: paths.phoneDigits,
    maskedPhone,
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
  const paths = resolveCanonicalSimPaths({ phoneDigits: params.phoneDigits, authRoot, backupsRoot, timestamp: nowMs });
  const maskedPhone = maskMsisdnAeg043p(paths.phoneDigits);

  if (
    params.isUnderReview ||
    isReservedUnderReviewDigits(paths.phoneDigits) ||
    fleetRolePolicyService.isSimUnderReviewSync(paths.phoneDigits)
  ) {
    return {
      status: 'SKIPPED_UNDER_REVIEW',
      restored: false,
      phoneDigits: paths.phoneDigits,
      maskedPhone,
      reason: 'UNDER_REVIEW_READ_ONLY',
    };
  }
  if (!fs.existsSync(paths.archivePath)) {
    return {
      status: 'MISSING_ARCHIVE',
      restored: false,
      phoneDigits: paths.phoneDigits,
      maskedPhone,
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

  try {
    fs.mkdirSync(authRoot, { recursive: true });
    execFileSync('tar', ['-xzf', paths.archivePath, '-C', authRoot], { stdio: 'pipe' });
  } catch {
    return quarantineMismatchedArchive({
      paths,
      reason: 'CORRUPT_ARCHIVE_EXTRACTION_FAILED',
      expectedSha256,
      actualSha256,
      nowMs,
      onRecoveryEvent: params.onRecoveryEvent,
    });
  }
  const removedLocks = stripStaleLocksInSessionDir(paths.authDir);
  params.onRecoveryEvent?.({
    phoneDigits: paths.phoneDigits,
    maskedPhone,
    tier: 'RECOVERED',
    detail: 'CANONICAL_SNAPSHOT_RESTORED',
  });
  return {
    status: 'RESTORED',
    restored: true,
    phoneDigits: paths.phoneDigits,
    maskedPhone,
    authDir: paths.authDir,
    sha256: actualSha256,
    removedLocks,
  };
}

export function archiveCanonicalSnapshotToRetired(params: {
  readonly phoneDigits: string;
  readonly backupsRoot?: string;
  readonly nowMs?: number;
  readonly isUnderReview?: boolean;
}): { readonly archived: boolean; readonly retiredArchivePath: string | null } {
  const backupsRoot = path.resolve(params.backupsRoot ?? CANONICAL_BACKUPS_ROOT_DIR);
  const nowMs = params.nowMs ?? Date.now();
  const paths = resolveCanonicalSimPaths({ phoneDigits: params.phoneDigits, backupsRoot, timestamp: nowMs });
  if (
    params.isUnderReview ||
    isReservedUnderReviewDigits(paths.phoneDigits) ||
    fleetRolePolicyService.isSimUnderReviewSync(paths.phoneDigits)
  ) {
    return { archived: false, retiredArchivePath: null };
  }
  if (!fs.existsSync(paths.archivePath) && !fs.existsSync(paths.sha256Path)) {
    return { archived: false, retiredArchivePath: null };
  }
  const retiredDir = path.join(backupsRoot, '.retired');
  fs.mkdirSync(retiredDir, { recursive: true });
  const retiredArchivePath = path.join(retiredDir, `${paths.phoneDigits}-${nowMs}.tar.gz`);
  if (fs.existsSync(paths.archivePath)) fs.renameSync(paths.archivePath, retiredArchivePath);
  if (fs.existsSync(paths.sha256Path)) fs.renameSync(paths.sha256Path, `${retiredArchivePath}.sha256`);
  return { archived: true, retiredArchivePath };
}
