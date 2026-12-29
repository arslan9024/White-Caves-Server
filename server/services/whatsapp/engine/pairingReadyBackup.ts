import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  formatPhoneSessionId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  normalizePhoneDigits,
} from '../fleet/fleetCanonicalIndex.fp.js';
import {
  createCanonicalSimSnapshot,
  type CreateCanonicalSnapshotResult,
} from '../fleet/fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from '../fleet/fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  SOVEREIGN_MASTER_DIGITS,
} from '../fleet/fleetRoles.constants.js';
import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';

export interface AuthBackupFileEntry {
  relativePath: string;
  sizeBytes: number;
  sha256: string;
}

export interface AuthBackupManifest {
  clientId: string;
  createdAt: string;
  sourceDir: string;
  fileCount: number;
  overallSha256: string;
  files: AuthBackupFileEntry[];
}

function hashFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function collectFilesRecursive(dir: string, baseDir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'Cache' || entry.name === 'Code Cache' || entry.name === 'GPUCache') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return out.sort();
}

function resolvePhoneDigitsForReady(phoneOrSessionId: string): string | null {
  const raw = String(phoneOrSessionId ?? '').trim();
  if (!raw) return null;
  if (isReservedSovereignMasterDigits(raw)) return SOVEREIGN_MASTER_DIGITS;
  const direct = normalizePhoneDigits(raw);
  if (direct) return direct;
  return fleetRolePolicyService.getPolicyBySimSync(raw)?.phoneDigits ?? null;
}

/**
 * Creates atomic `.tar.gz` + `.tar.gz.sha256` canonical snapshot on READY
 * and updates `FleetRolePolicyService.updateSnapshotDigest`.
 * Never mutates disk for `UNDER_REVIEW` SIMs.
 */
export function persistCanonicalReadySnapshot(
  phoneOrSessionId: string,
  authRoot: string = path.resolve(process.cwd(), CANONICAL_AUTH_ROOT_DIR),
  backupsRoot: string = path.resolve(process.cwd(), CANONICAL_BACKUPS_ROOT_DIR),
): CreateCanonicalSnapshotResult | null {
  const raw = String(phoneOrSessionId ?? '').trim();
  const isUnderReview =
    isReservedUnderReviewDigits(raw) || fleetRolePolicyService.isSimUnderReviewSync(raw);

  const phoneDigits = resolvePhoneDigitsForReady(raw);
  if (!phoneDigits) {
    if (isUnderReview) {
      return {
        ok: false,
        skipped: true,
        reason: 'UNDER_REVIEW_READ_ONLY',
        phoneDigits: raw,
        sessionId: raw,
        archivePath: '',
        sha256Path: '',
        sha256: null,
      };
    }
    return null;
  }

  const snap = createCanonicalSimSnapshot({
    phoneDigits,
    authRoot,
    backupsRoot,
    isUnderReview,
  });

  if (snap.ok && snap.sha256) {
    void fleetRolePolicyService.updateSnapshotDigest(phoneDigits, snap.sha256).catch(() => undefined);
  }
  return snap;
}

/**
 * Persists a checksum-verified snapshot of the LocalAuth session directory
 * into `.wwebjs_auth_backups/` upon READY confirmation.
 */
export function persistAuthBackupSnapshot(
  clientId: string,
  sessionPath: string,
  backupsRoot = path.resolve(process.cwd(), CANONICAL_BACKUPS_ROOT_DIR)
): AuthBackupManifest | null {
  if (
    isReservedUnderReviewDigits(clientId) ||
    fleetRolePolicyService.isSimUnderReviewSync(clientId)
  ) {
    return null;
  }

  const authRoot = path.basename(sessionPath).startsWith('session-')
    ? path.dirname(sessionPath)
    : sessionPath;
  persistCanonicalReadySnapshot(clientId, authRoot, backupsRoot);

  const safeId = clientId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const candidateSessionDir = path.join(sessionPath, `session-${safeId}`);
  const sourceDir = fs.existsSync(candidateSessionDir) ? candidateSessionDir : sessionPath;
  if (!fs.existsSync(sourceDir)) return null;

  const targetDir = path.join(backupsRoot, safeId);
  fs.mkdirSync(targetDir, { recursive: true });

  const relFiles = collectFilesRecursive(sourceDir, sourceDir);
  const files: AuthBackupFileEntry[] = [];
  const overallHash = crypto.createHash('sha256');

  for (const rel of relFiles) {
    const srcFile = path.join(sourceDir, rel);
    const dstFile = path.join(targetDir, 'session', rel);
    fs.mkdirSync(path.dirname(dstFile), { recursive: true });
    fs.copyFileSync(srcFile, dstFile);
    const sha256 = hashFileSha256(dstFile);
    const sizeBytes = fs.statSync(dstFile).size;
    files.push({ relativePath: rel, sizeBytes, sha256 });
    overallHash.update(`${rel}:${sha256}\n`);
  }

  const manifest: AuthBackupManifest = {
    clientId: safeId,
    createdAt: new Date().toISOString(),
    sourceDir,
    fileCount: files.length,
    overallSha256: overallHash.digest('hex'),
    files,
  };

  const manifestPath = path.join(targetDir, 'manifest.json');
  const tmpPath = `${manifestPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
  fs.renameSync(tmpPath, manifestPath);

  // Rotate 3-generation SHA-256 vault (gen-3 <- gen-2 <- gen-1) for Tier-3 watchdog restore
  const gen1 = path.join(targetDir, 'gen-1');
  const gen2 = path.join(targetDir, 'gen-2');
  const gen3 = path.join(targetDir, 'gen-3');
  if (fs.existsSync(gen3)) fs.rmSync(gen3, { recursive: true, force: true });
  if (fs.existsSync(gen2)) fs.renameSync(gen2, gen3);
  if (fs.existsSync(gen1)) fs.renameSync(gen1, gen2);
  fs.mkdirSync(gen1, { recursive: true });
  for (const entry of files) {
    const src = path.join(targetDir, 'session', entry.relativePath);
    const dst = path.join(gen1, entry.relativePath);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  const shaManifestPath = path.join(gen1, 'snapshot.sha256.json');
  fs.writeFileSync(`${shaManifestPath}.tmp`, JSON.stringify(manifest, null, 2), 'utf-8');
  fs.renameSync(`${shaManifestPath}.tmp`, shaManifestPath);

  const resolvedDigits = resolvePhoneDigitsForReady(clientId) ?? safeId;
  const resolvedSessionId = normalizePhoneDigits(clientId)
    ? formatPhoneSessionId(resolvedDigits)
    : safeId;

  void whatsAppFleetPersistenceService.recordLifecycleEvent({
    sessionId: resolvedSessionId,
    phoneDigits: resolvedDigits,
    eventType: 'VAULT_BACKUP',
    authDirPath: sourceDir,
    reason: 'ready_backup_snapshot',
    metadata: {
      fileCount: manifest.fileCount,
      overallSha256: manifest.overallSha256,
    },
  }).catch(() => undefined);

  return manifest;
}

export function verifyAuthBackupSnapshot(
  clientId: string,
  backupsRoot = path.resolve(process.cwd(), CANONICAL_BACKUPS_ROOT_DIR)
): { valid: boolean; manifest: AuthBackupManifest | null; reason?: string } {
  const safeId = clientId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const targetDir = path.join(backupsRoot, safeId);
  const manifestPath = path.join(targetDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, manifest: null, reason: 'manifest.json missing' };
  }

  let manifest: AuthBackupManifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as AuthBackupManifest;
  } catch (err) {
    return { valid: false, manifest: null, reason: `Invalid manifest.json: ${String(err)}` };
  }
  const overallHash = crypto.createHash('sha256');

  for (const entry of manifest.files) {
    const filePath = path.join(targetDir, 'session', entry.relativePath);
    if (!fs.existsSync(filePath)) {
      return { valid: false, manifest, reason: `Missing backup file: ${entry.relativePath}` };
    }
    const actualSha = hashFileSha256(filePath);
    if (actualSha !== entry.sha256) {
      return { valid: false, manifest, reason: `Checksum mismatch: ${entry.relativePath}` };
    }
    overallHash.update(`${entry.relativePath}:${actualSha}\n`);
  }

  if (overallHash.digest('hex') !== manifest.overallSha256) {
    return { valid: false, manifest, reason: 'Overall manifest checksum mismatch' };
  }

  return { valid: true, manifest };
}
