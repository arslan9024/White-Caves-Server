/**
 * snapshotChecksum.fp.ts — Pure functional SHA-256 manifest generation,
 * integrity validation, and auto-rollback selection for WhatsApp session
 * backup snapshots.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateSessionDirIntegrity,
  type BackupSnapshotCandidate,
} from './sessionRecovery.service.js';

export const SNAPSHOT_MANIFEST_FILENAME = 'snapshot.sha256.json';

export interface SnapshotChecksumManifest {
  version: 1;
  createdAt: string;
  files: Record<string, string>;
}

export interface SnapshotValidationResult {
  valid: boolean;
  reason?: string;
  checkedFiles: number;
}

export interface SnapshotRollbackSelection {
  selected: BackupSnapshotCandidate | null;
  rolledBackFrom: string[];
}

export function computeFileSha256(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function collectRelativeFiles(rootDir: string, currentDir: string, out: string[]): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectRelativeFiles(rootDir, full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (rel !== SNAPSHOT_MANIFEST_FILENAME) {
        out.push(rel);
      }
    }
  }
}

export function generateSnapshotManifest(snapshotDir: string): SnapshotChecksumManifest {
  const relFiles: string[] = [];
  if (fs.existsSync(snapshotDir)) {
    collectRelativeFiles(snapshotDir, snapshotDir, relFiles);
  }
  relFiles.sort();

  const files: Record<string, string> = {};
  for (const rel of relFiles) {
    const full = path.join(snapshotDir, rel);
    files[rel] = computeFileSha256(full);
  }

  return {
    version: 1,
    createdAt: new Date(Date.now()).toISOString(),
    files,
  };
}

export function writeSnapshotManifest(snapshotDir: string): SnapshotChecksumManifest {
  const manifest = generateSnapshotManifest(snapshotDir);
  const manifestPath = path.join(snapshotDir, SNAPSHOT_MANIFEST_FILENAME);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  return manifest;
}

export function validateSnapshotManifest(snapshotDir: string): SnapshotValidationResult {
  const manifestPath = path.join(snapshotDir, SNAPSHOT_MANIFEST_FILENAME);
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, reason: 'MISSING_MANIFEST', checkedFiles: 0 };
  }

  let parsed: SnapshotChecksumManifest;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as SnapshotChecksumManifest;
  } catch {
    return { valid: false, reason: 'INVALID_MANIFEST_JSON', checkedFiles: 0 };
  }

  if (!parsed || parsed.version !== 1 || typeof parsed.files !== 'object' || !parsed.files) {
    return { valid: false, reason: 'MALFORMED_MANIFEST', checkedFiles: 0 };
  }

  const entries = Object.entries(parsed.files);
  for (const [relPath, expectedHash] of entries) {
    const fullPath = path.join(snapshotDir, relPath);
    if (!fs.existsSync(fullPath)) {
      return { valid: false, reason: `MISSING_FILE:${relPath}`, checkedFiles: entries.length };
    }
    const actualHash = computeFileSha256(fullPath);
    if (actualHash !== expectedHash) {
      return { valid: false, reason: `CHECKSUM_MISMATCH:${relPath}`, checkedFiles: entries.length };
    }
  }

  return { valid: true, checkedFiles: entries.length };
}

export function selectValidSnapshotWithRollback(
  backupsRoot: string,
  phoneDigits: string,
): SnapshotRollbackSelection {
  const safeId = phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '');
  const simBackupDir = path.join(backupsRoot, safeId);
  if (!safeId || !fs.existsSync(simBackupDir)) {
    return { selected: null, rolledBackFrom: [] };
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(simBackupDir, { withFileTypes: true });
  } catch {
    return { selected: null, rolledBackFrom: [] };
  }

  const dirs = entries
    .filter((e) => e.isDirectory())
    .map((e) => {
      const fullPath = path.join(simBackupDir, e.name);
      const stat = fs.statSync(fullPath);
      return { name: e.name, fullPath, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const rolledBackFrom: string[] = [];
  for (const dir of dirs) {
    const dirIntegrity = validateSessionDirIntegrity(dir.fullPath);
    const manifestIntegrity = validateSnapshotManifest(dir.fullPath);
    if (dirIntegrity.valid && manifestIntegrity.valid) {
      return {
        selected: {
          name: dir.name,
          fullPath: dir.fullPath,
          mtimeMs: dir.mtimeMs,
          valid: true,
        },
        rolledBackFrom,
      };
    }
    rolledBackFrom.push(dir.name);
  }

  return { selected: null, rolledBackFrom };
}
