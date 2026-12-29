import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  inspectSimVaultStatus,
  QUARANTINE_DIR_NAME,
  restoreWithThreeGenFallback,
  SNAPSHOT_SHA256_FILENAME,
  validateSnapshotSha256,
  writeSnapshotSha256Atomic,
} from './sessionVaultIntegrity.service.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-integrity-'));
  tempDirs.push(dir);
  return dir;
}

function createValidSessionTree(dir: string, payload = 'session-data'): void {
  fs.mkdirSync(path.join(dir, 'Default', 'Local Storage'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Default', 'IndexedDB'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Default', 'Local Storage', 'data.ldb'), payload, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('sessionVaultIntegrity.service', () => {
  it('writes snapshot.sha256.json atomically and validates intact snapshots', () => {
    const root = makeTempDir();
    const snap = path.join(root, 'gen-1');
    createValidSessionTree(snap, 'clean-v1');

    const manifest = writeSnapshotSha256Atomic(snap, '971500001234', 1_700_000_000_000);
    expect(manifest.rootSha256).toHaveLength(64);
    expect(fs.existsSync(path.join(snap, SNAPSHOT_SHA256_FILENAME))).toBe(true);
    expect(fs.existsSync(path.join(snap, `${SNAPSHOT_SHA256_FILENAME}.tmp`))).toBe(false);
    expect(validateSnapshotSha256(snap).valid).toBe(true);
  });

  it('quarantines corrupt gen-1 and falls back to valid gen-2 while stripping Chromium locks', () => {
    const root = makeTempDir();
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    const quarantineRoot = path.join(root, QUARANTINE_DIR_NAME);
    const targetDir = path.join(root, '.wwebjs_auth', 'session-971500001234');

    const gen1 = path.join(backupsRoot, '971500001234', 'gen-1');
    createValidSessionTree(gen1, 'gen1-ok');
    writeSnapshotSha256Atomic(gen1, '971500001234', 1000);
    // Corrupt gen-1 after hashing
    fs.writeFileSync(path.join(gen1, 'Default', 'Local Storage', 'data.ldb'), 'tampered', 'utf8');

    const gen2 = path.join(backupsRoot, '971500001234', 'gen-2');
    createValidSessionTree(gen2, 'gen2-ok');
    writeSnapshotSha256Atomic(gen2, '971500001234', 2000);
    fs.writeFileSync(path.join(gen2, 'SingletonLock'), 'stale', 'utf8');
    fs.writeFileSync(path.join(gen2, 'SingletonCookie'), 'stale', 'utf8');
    fs.writeFileSync(path.join(gen2, 'SingletonSocket'), 'stale', 'utf8');

    const result = restoreWithThreeGenFallback({
      backupsRoot,
      quarantineRoot,
      phoneDigits: '971500001234',
      targetSessionDir: targetDir,
      nowMs: 5000,
    });

    expect(result.ok).toBe(true);
    expect(result.restoredGen).toBe('gen-2');
    expect(result.quarantinedCount).toBe(1);
    expect(fs.existsSync(path.join(quarantineRoot, '971500001234', '5000'))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, 'SingletonLock'))).toBe(false);
    expect(fs.existsSync(path.join(targetDir, 'SingletonCookie'))).toBe(false);
    expect(fs.existsSync(path.join(targetDir, 'SingletonSocket'))).toBe(false);

    const status = inspectSimVaultStatus(backupsRoot, quarantineRoot, '971500001234');
    expect(status.verifiedSnapshots).toBe(1);
    expect(status.quarantinedCount).toBe(1);
    expect(status.lastVerifiedAtMs).toBe(2000);
  });

  it('returns NEEDS_PAIRING when all 3 generations fail integrity', () => {
    const root = makeTempDir();
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    const quarantineRoot = path.join(root, QUARANTINE_DIR_NAME);
    const targetDir = path.join(root, '.wwebjs_auth', 'session-971500009999');

    for (const gen of ['gen-1', 'gen-2', 'gen-3']) {
      const genDir = path.join(backupsRoot, '971500009999', gen);
      createValidSessionTree(genDir, gen);
      // Missing snapshot.sha256.json
    }

    const result = restoreWithThreeGenFallback({
      backupsRoot,
      quarantineRoot,
      phoneDigits: '971500009999',
      targetSessionDir: targetDir,
      nowMs: 9000,
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('NEEDS_PAIRING');
    expect(result.quarantinedCount).toBe(3);
  });
});
