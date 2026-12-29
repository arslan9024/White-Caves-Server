/**
 * sessionVaultIntegrity.fp.ts — Atomic SHA-256 snapshot manifest generation/validation,
 * Chromium lockfile stripping, and recursive 3-generation quarantine fallback.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  RECOVERY_LOCK_FILENAMES,
  validateSessionDirIntegrity,
} from './sessionRecovery.service.js';

export const SNAPSHOT_SHA256_FILENAME = 'snapshot.sha256.json';
export const QUARANTINE_DIR_NAME = '.wwebjs_auth_quarantine';
export const VAULT_GENERATIONS = ['gen-1', 'gen-2', 'gen-3'] as const;

export interface SnapshotSha256Manifest {
  version: 1;
  phoneDigits: string;
  generatedAtMs: number;
  files: Record<string, string>;
  rootSha256: string;
}

export interface SnapshotValidationResult {
  valid: boolean;
  reason?: string;
  manifest?: SnapshotSha256Manifest;
}

export interface ThreeGenRestoreResult {
  ok: boolean;
  restoredGen?: string;
  reason?: 'NEEDS_PAIRING';
  quarantinedCount: number;
  verifiedSnapshots: number;
}

export interface SimVaultStatusSummary {
  verifiedSnapshots: number;
  quarantinedCount: number;
  lastVerifiedAtMs: number | null;
}

function sanitizePhoneDigits(phoneDigits: string): string {
  return phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '');
}

function collectFilesRecursively(baseDir: string, currentDir: string, out: string[]): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursively(baseDir, fullPath, out);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      const base = path.basename(fullPath);
      if (
        base === SNAPSHOT_SHA256_FILENAME ||
        base === `${SNAPSHOT_SHA256_FILENAME}.tmp` ||
        (RECOVERY_LOCK_FILENAMES as readonly string[]).includes(base)
      ) {
        continue;
      }
      out.push(rel);
    }
  }
}

export function computeSnapshotSha256(
  snapshotDir: string,
  phoneDigits: string,
  nowMs: number = Date.now(),
): SnapshotSha256Manifest {
  const relFiles: string[] = [];
  if (fs.existsSync(snapshotDir)) {
    collectFilesRecursively(snapshotDir, snapshotDir, relFiles);
  }
  relFiles.sort();

  const files: Record<string, string> = {};
  const rootHash = crypto.createHash('sha256');
  for (const rel of relFiles) {
    const content = fs.readFileSync(path.join(snapshotDir, rel));
    const fileHash = crypto.createHash('sha256').update(content).digest('hex');
    files[rel] = fileHash;
    rootHash.update(`${rel}:${fileHash}\n`);
  }

  return {
    version: 1,
    phoneDigits: sanitizePhoneDigits(phoneDigits),
    generatedAtMs: nowMs,
    files,
    rootSha256: rootHash.digest('hex'),
  };
}

export function writeSnapshotSha256Atomic(
  snapshotDir: string,
  phoneDigits: string,
  nowMs: number = Date.now(),
): SnapshotSha256Manifest {
  const manifest = computeSnapshotSha256(snapshotDir, phoneDigits, nowMs);
  const finalPath = path.join(snapshotDir, SNAPSHOT_SHA256_FILENAME);
  const tmpPath = path.join(snapshotDir, `${SNAPSHOT_SHA256_FILENAME}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmpPath, finalPath);
  return manifest;
}

export function validateSnapshotSha256(snapshotDir: string): SnapshotValidationResult {
  const manifestPath = path.join(snapshotDir, SNAPSHOT_SHA256_FILENAME);
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, reason: 'MISSING_SHA256_MANIFEST' };
  }

  let parsed: SnapshotSha256Manifest;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as SnapshotSha256Manifest;
  } catch {
    return { valid: false, reason: 'CORRUPT_SHA256_MANIFEST' };
  }

  if (!parsed || typeof parsed.rootSha256 !== 'string' || !parsed.files) {
    return { valid: false, reason: 'INVALID_SHA256_SCHEMA' };
  }

  const actual = computeSnapshotSha256(snapshotDir, parsed.phoneDigits || 'unknown', parsed.generatedAtMs);
  if (actual.rootSha256 !== parsed.rootSha256) {
    return { valid: false, reason: 'SHA256_MISMATCH', manifest: parsed };
  }

  return { valid: true, manifest: parsed };
}

export function stripChromiumLocksFromDir(targetDir: string): string[] {
  const removed: string[] = [];
  const dirsToCheck = [targetDir, path.join(targetDir, 'Default')];
  for (const dir of dirsToCheck) {
    if (!fs.existsSync(dir)) continue;
    for (const lockName of RECOVERY_LOCK_FILENAMES) {
      const lockPath = path.join(dir, lockName);
      if (fs.existsSync(lockPath)) {
        fs.rmSync(lockPath, { force: true });
        removed.push(lockPath);
      }
    }
  }
  return removed;
}

export function quarantineCorruptSnapshot(
  quarantineRoot: string,
  phoneDigits: string,
  snapshotDir: string,
  nowMs: number = Date.now(),
): string {
  const safeId = sanitizePhoneDigits(phoneDigits) || 'unknown';
  const destDir = path.join(quarantineRoot, safeId, String(nowMs));
  fs.mkdirSync(path.dirname(destDir), { recursive: true });
  fs.cpSync(snapshotDir, destDir, { recursive: true, force: true });
  fs.rmSync(snapshotDir, { recursive: true, force: true });
  return destDir;
}

export function restoreWithThreeGenFallback(options: {
  backupsRoot: string;
  quarantineRoot: string;
  phoneDigits: string;
  targetSessionDir: string;
  generations?: readonly string[];
  nowMs?: number;
}): ThreeGenRestoreResult {
  const safeId = sanitizePhoneDigits(options.phoneDigits);
  const gens = options.generations ?? VAULT_GENERATIONS;
  const nowMs = options.nowMs ?? Date.now();
  let quarantinedCount = 0;

  for (let i = 0; i < gens.length; i++) {
    const gen = gens[i];
    const genDir = path.join(options.backupsRoot, safeId, gen);
    if (!fs.existsSync(genDir)) continue;

    const integrity = validateSessionDirIntegrity(genDir);
    const sha = validateSnapshotSha256(genDir);
    if (!integrity.valid || !sha.valid) {
      quarantineCorruptSnapshot(options.quarantineRoot, safeId, genDir, nowMs + i);
      quarantinedCount += 1;
      continue;
    }

    fs.rmSync(options.targetSessionDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(options.targetSessionDir), { recursive: true });
    fs.cpSync(genDir, options.targetSessionDir, { recursive: true, force: true });
    stripChromiumLocksFromDir(options.targetSessionDir);

    return {
      ok: true,
      restoredGen: gen,
      quarantinedCount,
      verifiedSnapshots: 1,
    };
  }

  return {
    ok: false,
    reason: 'NEEDS_PAIRING',
    quarantinedCount,
    verifiedSnapshots: 0,
  };
}

export function inspectSimVaultStatus(
  backupsRoot: string,
  quarantineRoot: string,
  phoneDigits: string,
): SimVaultStatusSummary {
  const safeId = sanitizePhoneDigits(phoneDigits);
  let verifiedSnapshots = 0;
  let lastVerifiedAtMs: number | null = null;

  for (const gen of VAULT_GENERATIONS) {
    const genDir = path.join(backupsRoot, safeId, gen);
    if (!fs.existsSync(genDir)) continue;
    const integrity = validateSessionDirIntegrity(genDir);
    const sha = validateSnapshotSha256(genDir);
    if (integrity.valid && sha.valid) {
      verifiedSnapshots += 1;
      const ts = sha.manifest?.generatedAtMs ?? null;
      if (ts !== null && (lastVerifiedAtMs === null || ts > lastVerifiedAtMs)) {
        lastVerifiedAtMs = ts;
      }
    }
  }

  let quarantinedCount = 0;
  const qDir = path.join(quarantineRoot, safeId);
  if (fs.existsSync(qDir)) {
    try {
      quarantinedCount = fs.readdirSync(qDir, { withFileTypes: true }).filter((d) => d.isDirectory()).length;
    } catch {
      quarantinedCount = 0;
    }
  }

  return { verifiedSnapshots, quarantinedCount, lastVerifiedAtMs };
}
