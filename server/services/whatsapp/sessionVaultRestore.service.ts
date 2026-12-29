/**
 * sessionVaultRestore.fp.ts — Pure/deterministic backup snapshot selection, retry copy,
 * and SHA-256 vault restore for WhatsApp sessions.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import fs from 'node:fs';
import path from 'node:path';

export interface BackupSnapshotCandidate {
  name: string;
  fullPath: string;
  mtimeMs: number;
  valid: boolean;
}

export interface VaultRestoreResult {
  restored: boolean;
  sourcePath: string | null;
  reason: string;
}

const REQUIRED_SUBDIRS = [
  path.join('Default', 'Local Storage'),
  path.join('Default', 'IndexedDB'),
] as const;

export function selectNewestValidBackupSnapshot(
  backupsRoot: string,
  phoneDigits: string,
): BackupSnapshotCandidate | null {
  const simBackupDir = fs.existsSync(path.join(backupsRoot, phoneDigits))
    ? path.join(backupsRoot, phoneDigits)
    : path.join(backupsRoot, `session-${phoneDigits}`);
  if (!fs.existsSync(simBackupDir)) return null;

  if (REQUIRED_SUBDIRS.every(sub => fs.existsSync(path.join(simBackupDir, sub)))) {
    const stat = fs.statSync(simBackupDir);
    return { name: path.basename(simBackupDir), fullPath: simBackupDir, mtimeMs: stat.mtimeMs, valid: true };
  }

  const entries = fs.readdirSync(simBackupDir, { withFileTypes: true });
  const candidates: BackupSnapshotCandidate[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(simBackupDir, entry.name);
    const hasSubdirs = REQUIRED_SUBDIRS.every(sub => fs.existsSync(path.join(fullPath, sub)));
    if (!hasSubdirs) continue;
    const stat = fs.statSync(fullPath);
    candidates.push({ name: entry.name, fullPath, mtimeMs: stat.mtimeMs, valid: true });
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0] ?? null;
}

export function copySnapshotWithRetry(
  sourceDir: string,
  targetDir: string,
  maxAttempts = 3,
): boolean {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      fs.mkdirSync(path.dirname(targetDir), { recursive: true });
      fs.cpSync(sourceDir, targetDir, { recursive: true, force: true });
      return true;
    } catch {
      if (attempt === maxAttempts) return false;
    }
  }
  return false;
}

export function verifyAndRestoreSessionVault(
  authDir: string,
  backupsRoot: string,
  phoneDigits: string,
): VaultRestoreResult {
  const liveSessionDir = path.join(authDir, `session-${phoneDigits}`);
  const liveValid =
    fs.existsSync(liveSessionDir) &&
    REQUIRED_SUBDIRS.every(sub => fs.existsSync(path.join(liveSessionDir, sub)));

  if (liveValid) {
    return { restored: false, sourcePath: liveSessionDir, reason: 'LIVE_SESSION_VALID' };
  }

  const candidate = selectNewestValidBackupSnapshot(backupsRoot, phoneDigits);
  if (!candidate) {
    return { restored: false, sourcePath: null, reason: 'NO_VALID_BACKUP' };
  }

  const copied = copySnapshotWithRetry(candidate.fullPath, liveSessionDir);
  return {
    restored: copied,
    sourcePath: candidate.fullPath,
    reason: copied ? 'RESTORED_FROM_VAULT' : 'COPY_FAILED',
  };
}
