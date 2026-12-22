/**
 * vaultArchive.fp.ts — Pure FP vault snapshot inspection & warm-up seeding.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P (Masked identifiers)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export type VaultSnapshotState = 'MISSING' | 'CORRUPT_EMPTY' | 'CHECKSUM_MISMATCH' | 'VALID';

export interface VaultInspectionResult {
  state: VaultSnapshotState;
  archivePath: string;
  checksumPath: string;
  sizeBytes: number;
}

export interface VaultWarmupResult {
  fallbackAction: 'USE_VAULT' | 'SEEDED_FROM_LEGACY' | 'DIRECT_PAIRING';
  reason: 'VAULT_VALID' | 'VAULT_WARMUP_SEEDED' | 'COLD_BOOT_NO_VAULT';
  state: VaultSnapshotState;
  seededFrom?: string;
}

const ARCHIVE_FILENAME = 'latest.tar.gz';
const CHECKSUM_FILENAME = 'latest.sha256';
const MANIFEST_FILENAME = 'vault.manifest.json';

const TAR_EXCLUDES = [
  '--exclude=Singleton*',
  '--exclude=LOCK',
  '--exclude=Cache',
  '--exclude=Cache/*',
] as const;

export interface VaultManifest {
  readonly sessionId: string;
  readonly archive: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly capturedAtIso: string;
}

function computeSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function inspectVaultSnapshot(vaultDir: string): VaultInspectionResult {
  const archivePath = path.join(vaultDir, ARCHIVE_FILENAME);
  const checksumPath = path.join(vaultDir, CHECKSUM_FILENAME);

  if (!fs.existsSync(archivePath)) {
    return { state: 'MISSING', archivePath, checksumPath, sizeBytes: 0 };
  }

  const stat = fs.statSync(archivePath);
  if (!stat.isFile() || stat.size === 0) {
    return { state: 'CORRUPT_EMPTY', archivePath, checksumPath, sizeBytes: stat.size };
  }

  if (fs.existsSync(checksumPath)) {
    const expected = fs.readFileSync(checksumPath, 'utf8').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    const actual = computeSha256(archivePath).toLowerCase();
    if (!expected || expected !== actual) {
      return { state: 'CHECKSUM_MISMATCH', archivePath, checksumPath, sizeBytes: stat.size };
    }
  }

  return { state: 'VALID', archivePath, checksumPath, sizeBytes: stat.size };
}

function hasNonEmptyDir(dirPath: string): boolean {
  if (!fs.existsSync(dirPath)) return false;
  try {
    return fs.readdirSync(dirPath).length > 0;
  } catch {
    return false;
  }
}

export function isValidLegacySessionDir(sessionDir: string): boolean {
  if (!fs.existsSync(sessionDir)) return false;
  const indexedDb = path.join(sessionDir, 'Default', 'IndexedDB');
  const localStorage = path.join(sessionDir, 'Default', 'Local Storage');
  return hasNonEmptyDir(indexedDb) || hasNonEmptyDir(localStorage);
}

export function captureAtomicVaultSnapshot(sourceDir: string, vaultDir: string): void {
  fs.mkdirSync(vaultDir, { recursive: true });
  const tmpArchive = path.join(vaultDir, `${ARCHIVE_FILENAME}.tmp`);
  const tmpChecksum = path.join(vaultDir, `${CHECKSUM_FILENAME}.tmp`);
  const tmpManifest = path.join(vaultDir, `${MANIFEST_FILENAME}.tmp`);
  const finalArchive = path.join(vaultDir, ARCHIVE_FILENAME);
  const finalChecksum = path.join(vaultDir, CHECKSUM_FILENAME);
  const finalManifest = path.join(vaultDir, MANIFEST_FILENAME);

  execFileSync(
    'tar',
    [...TAR_EXCLUDES, '-czf', tmpArchive, '-C', path.dirname(sourceDir), path.basename(sourceDir)],
    {
      stdio: 'ignore',
      timeout: 30_000,
    },
  );

  const digest = computeSha256(tmpArchive);
  const sizeBytes = fs.statSync(tmpArchive).size;
  const manifest: VaultManifest = {
    sessionId: path.basename(sourceDir),
    archive: ARCHIVE_FILENAME,
    sha256: digest,
    sizeBytes,
    capturedAtIso: new Date(Date.now()).toISOString(),
  };

  fs.writeFileSync(tmpChecksum, `${digest}  ${ARCHIVE_FILENAME}\n`, 'utf8');
  fs.writeFileSync(tmpManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  fs.renameSync(tmpArchive, finalArchive);
  fs.renameSync(tmpChecksum, finalChecksum);
  fs.renameSync(tmpManifest, finalManifest);
}

export function resolveVaultOrWarmupSeed(
  vaultDir: string,
  legacyAuthCandidates: string[],
): VaultWarmupResult {
  const inspection = inspectVaultSnapshot(vaultDir);
  if (inspection.state === 'VALID') {
    return {
      fallbackAction: 'USE_VAULT',
      reason: 'VAULT_VALID',
      state: inspection.state,
    };
  }

  if (inspection.state === 'MISSING' || inspection.state === 'CORRUPT_EMPTY') {
    for (const candidate of legacyAuthCandidates) {
      if (isValidLegacySessionDir(candidate)) {
        captureAtomicVaultSnapshot(candidate, vaultDir);
        return {
          fallbackAction: 'SEEDED_FROM_LEGACY',
          reason: 'VAULT_WARMUP_SEEDED',
          state: 'VALID',
          seededFrom: path.basename(candidate),
        };
      }
    }
  }

  return {
    fallbackAction: 'DIRECT_PAIRING',
    reason: 'COLD_BOOT_NO_VAULT',
    state: inspection.state,
  };
}
