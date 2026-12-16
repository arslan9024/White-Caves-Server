/**
 * sessionSnapshotVault.fp.ts — Pure & filesystem helpers for WhatsApp backup
 * snapshot selection, SHA-256 verification, and EPERM/EBUSY-safe vault restoration.
 * AEG-042 (<320 lines) | AEG-046 (FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { validateSessionDirIntegrity, terminateOrphanedChromiumForSession } from './sessionRecovery.fp.js';
import { validateSnapshotSha256 } from './sessionVaultIntegrity.fp.js';

export * from './sessionVaultIntegrity.fp.js';

export interface BackupSnapshotCandidate {
  name: string;
  fullPath: string;
  mtimeMs: number;
  valid: boolean;
}

export interface VaultRestoreResult {
  simId: string;
  restored: boolean;
  reason: 'LIVE_VALID' | 'RESTORED_FROM_VAULT' | 'NO_VALID_BACKUP' | 'RESTORE_FAILED';
  sourceDir?: string;
}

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
