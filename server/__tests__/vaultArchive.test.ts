import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  inspectVaultSnapshot,
  resolveVaultOrWarmupSeed,
} from '../services/whatsapp/vaultArchive.service.js';

describe('vaultArchive.service', () => {
  let tmpRoot: string;
  let vaultDir: string;
  let legacyDir: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-archive-test-'));
    vaultDir = path.join(tmpRoot, '.linda-vault');
    legacyDir = path.join(tmpRoot, '.wwebjs_auth', 'session-971505760056');
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('returns MISSING when vault archive does not exist', () => {
    const res = inspectVaultSnapshot(vaultDir);
    expect(res.state).toBe('MISSING');
  });

  it('returns DIRECT_PAIRING (COLD_BOOT_NO_VAULT) when both vault and legacy session are missing', () => {
    const res = resolveVaultOrWarmupSeed(vaultDir, [legacyDir]);
    expect(res.fallbackAction).toBe('DIRECT_PAIRING');
    expect(res.reason).toBe('COLD_BOOT_NO_VAULT');
  });

  it('seeds .linda-vault from valid legacy session and returns VAULT_WARMUP_SEEDED', () => {
    const indexedDb = path.join(legacyDir, 'Default', 'IndexedDB');
    fs.mkdirSync(indexedDb, { recursive: true });
    fs.writeFileSync(path.join(indexedDb, '000001.log'), 'session-data', 'utf8');

    const res = resolveVaultOrWarmupSeed(vaultDir, [legacyDir]);
    expect(res.fallbackAction).toBe('SEEDED_FROM_LEGACY');
    expect(res.reason).toBe('VAULT_WARMUP_SEEDED');
    expect(fs.existsSync(path.join(vaultDir, 'latest.tar.gz'))).toBe(true);
    expect(fs.existsSync(path.join(vaultDir, 'latest.sha256'))).toBe(true);

    const after = inspectVaultSnapshot(vaultDir);
    expect(after.state).toBe('VALID');
  });
});
