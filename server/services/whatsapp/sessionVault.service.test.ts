import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionVaultService } from './sessionVault.service.js';
import {
  FLEET_MASTER_DISK_SESSION_ID,
  FLEET_MASTER_PHONE_DIGITS,
  FLEET_MASTER_SESSION_ID,
} from './fleet.constants.js';

describe('SessionVaultService', () => {
  let tmpDir: string;
  let vault: SessionVaultService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wc-vault-test-'));
    vault = new SessionVaultService(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('creates an atomic snapshot, verifies SHA-256, and restores while stripping SingletonLock', async () => {
    const activeDir = path.join(tmpDir, '.wwebjs_auth', FLEET_MASTER_DISK_SESSION_ID);
    await fs.mkdir(activeDir, { recursive: true });
    await fs.writeFile(path.join(activeDir, 'token.json'), '{"ok":true}', 'utf8');
    await fs.writeFile(path.join(activeDir, 'SingletonLock'), 'locked', 'utf8');

    const snap = await vault.createAtomicSnapshot(FLEET_MASTER_PHONE_DIGITS);
    expect(snap.ok).toBe(true);
    expect(snap.sha256).toMatch(/^[a-f0-9]{64}$/);

    // Simulate corrupt/partial active dir
    await fs.rm(activeDir, { recursive: true, force: true });
    await fs.mkdir(activeDir, { recursive: true });
    await fs.writeFile(path.join(activeDir, 'SingletonLock'), 'stale', 'utf8');

    const restored = await vault.restoreFromVaultIfValid(FLEET_MASTER_PHONE_DIGITS);
    expect(restored.ok).toBe(true);
    expect(restored.restored).toBe(true);

    const tokenContent = await fs.readFile(path.join(activeDir, 'token.json'), 'utf8');
    expect(tokenContent).toBe('{"ok":true}');
    await expect(fs.access(path.join(activeDir, 'SingletonLock'))).rejects.toThrow();
  });

  it('fails restore when SHA-256 checksum mismatches', async () => {
    const activeDir = path.join(tmpDir, '.wwebjs_auth', FLEET_MASTER_DISK_SESSION_ID);
    await fs.mkdir(activeDir, { recursive: true });
    await fs.writeFile(path.join(activeDir, 'token.json'), '{"ok":true}', 'utf8');

    const snap = await vault.createAtomicSnapshot(FLEET_MASTER_PHONE_DIGITS);
    expect(snap.ok).toBe(true);

    await fs.writeFile(snap.checksumPath, '0000000000000000000000000000000000000000000000000000000000000000\n', 'utf8');

    const restored = await vault.restoreFromVaultIfValid(FLEET_MASTER_PHONE_DIGITS);
    expect(restored.ok).toBe(false);
    expect(restored.restored).toBe(false);
    expect(restored.reason).toBe('SHA256_MISMATCH');
  });

  it('migrates legacy session-master folder and device-status JSON to session-971505760056', async () => {
    const legacyDir = path.join(tmpDir, '.wwebjs_auth', FLEET_MASTER_SESSION_ID);
    const deviceStatusDir = path.join(tmpDir, 'data', 'device-status');
    await fs.mkdir(legacyDir, { recursive: true });
    await fs.mkdir(deviceStatusDir, { recursive: true });
    await fs.writeFile(path.join(legacyDir, 'marker.txt'), 'master', 'utf8');
    await fs.writeFile(
      path.join(deviceStatusDir, '971505760056.json'),
      JSON.stringify({ phoneNumber: FLEET_MASTER_PHONE_DIGITS, sessionId: FLEET_MASTER_SESSION_ID }),
      'utf8',
    );

    const res = await vault.migrateLegacyAliasSessions([
      { phoneNumber: '+971505760056', legacySessionIds: [FLEET_MASTER_SESSION_ID] },
    ]);

    expect(res.migratedCount).toBe(1);
    const canonicalMarker = await fs.readFile(
      path.join(tmpDir, '.wwebjs_auth', FLEET_MASTER_DISK_SESSION_ID, 'marker.txt'),
      'utf8',
    );
    expect(canonicalMarker).toBe('master');

    const updatedJson = JSON.parse(
      await fs.readFile(path.join(deviceStatusDir, '971505760056.json'), 'utf8'),
    ) as { sessionId: string };
    expect(updatedJson.sessionId).toBe(FLEET_MASTER_DISK_SESSION_ID);
  });
});
