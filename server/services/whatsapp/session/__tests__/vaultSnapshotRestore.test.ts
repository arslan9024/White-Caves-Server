import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { VaultSnapshotRestoreService } from '../vaultSnapshotRestore.service.js';
import { FLEET_MASTER_DISK_SESSION_ID } from '../../fleet.constants.js';

const tempDirs: string[] = [];

function makeTempPair(): { vaultDir: string; sessionsDir: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'linda-vault-test-'));
  tempDirs.push(root);
  const vaultDir = path.join(root, '.linda-vault');
  const sessionsDir = path.join(root, '.linda-sessions');
  fs.mkdirSync(vaultDir, { recursive: true });
  fs.mkdirSync(sessionsDir, { recursive: true });
  return { vaultDir, sessionsDir };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('VaultSnapshotRestoreService', () => {
  it('restores a valid sha256-verified vault snapshot into .linda-sessions', () => {
    const { vaultDir, sessionsDir } = makeTempPair();
    const service = new VaultSnapshotRestoreService(vaultDir, sessionsDir);
    const sessionId = FLEET_MASTER_DISK_SESSION_ID;

    service.seedWarmupSnapshot(sessionId, Buffer.from('valid-auth-state'));
    const result = service.restoreOrFallback(sessionId);

    expect(result.restored).toBe(true);
    expect(result.state).toBe('READY');
    expect(result.maskedId).toBe('***0056');
    expect(
      fs.existsSync(path.join(sessionsDir, sessionId, 'Default', 'vault-restored.json'))
    ).toBe(true);
  });

  it('rejects corrupt snapshots and falls back to NEEDS_PAIRING without crash-looping', () => {
    const { vaultDir, sessionsDir } = makeTempPair();
    const service = new VaultSnapshotRestoreService(vaultDir, sessionsDir);
    const sessionId = FLEET_MASTER_DISK_SESSION_ID;

    const meta = service.seedWarmupSnapshot(sessionId, Buffer.from('original-bytes'));
    fs.writeFileSync(meta.filePath, Buffer.from('corrupted-bytes'));

    const result = service.restoreOrFallback(sessionId);
    expect(result.restored).toBe(false);
    expect(result.state).toBe('NEEDS_PAIRING');
    expect(result.reason).toMatch(/failed sha256/i);
  });
});
