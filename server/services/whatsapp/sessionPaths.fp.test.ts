import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';
  BACKUP_ROOT_DIR,
  LEGACY_WWEBJS_DIR,
  QUARANTINE_ROOT_DIR,
  RETIRED_ROOT_DIR,
  SESSION_ROOT_DIR,
  migrateLegacyWwebjsAuthDirs,
  resolveBackupFolder,
  resolveQuarantineFolder,
  resolveRetiredFolder,
  resolveSessionFolder,
  resolveSessionRoots,
} from './sessionPaths.service';

describe('sessionPaths.service', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves all canonical .linda-sessions* roots under baseDir', () => {
    const base = path.join(os.tmpdir(), 'wc-paths-test');
    const roots = resolveSessionRoots(base);
    expect(roots.sessionRoot).toBe(path.join(path.resolve(base), SESSION_ROOT_DIR));
    expect(roots.backupRoot).toBe(path.join(path.resolve(base), BACKUP_ROOT_DIR));
    expect(roots.quarantineRoot).toBe(path.join(path.resolve(base), QUARANTINE_ROOT_DIR));
    expect(roots.retiredRoot).toBe(path.join(path.resolve(base), RETIRED_ROOT_DIR));
  });

  it('resolves per-SIM session, backup, quarantine, and retired folders', () => {
    const base = path.join(os.tmpdir(), 'wc-sim-paths');
    expect(resolveSessionFolder(FLEET_MASTER_SESSION_ID, base)).toBe(
      path.join(path.resolve(base), SESSION_ROOT_DIR, FLEET_MASTER_DISK_SESSION_ID),
    );
    expect(resolveBackupFolder(FLEET_MASTER_SESSION_ID, base)).toBe(
      path.join(path.resolve(base), BACKUP_ROOT_DIR, FLEET_MASTER_DISK_SESSION_ID),
    );
    expect(resolveQuarantineFolder(FLEET_MASTER_SESSION_ID, 12345, base)).toBe(
      path.join(path.resolve(base), QUARANTINE_ROOT_DIR, 'session-971505760056-12345'),
    );
    expect(resolveRetiredFolder(FLEET_MASTER_SESSION_ID, 12345, base)).toBe(
      path.join(path.resolve(base), RETIRED_ROOT_DIR, 'session-master-12345'),
    );
  });

  it('auto-migrates stray .wwebjs_auth/session-* folders and retires duplicates', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-migrate-'));
    tempDirs.push(base);

    const legacyRoot = path.join(base, LEGACY_WWEBJS_DIR);
    fs.mkdirSync(path.join(legacyRoot, FLEET_MASTER_SESSION_ID), { recursive: true });
    fs.mkdirSync(path.join(legacyRoot, FLEET_MASTER_DISK_SESSION_ID), { recursive: true });

    // Pre-existing session-master in .linda-sessions should cause the legacy one to be retired
    fs.mkdirSync(path.join(base, SESSION_ROOT_DIR, FLEET_MASTER_SESSION_ID), { recursive: true });

    const result = migrateLegacyWwebjsAuthDirs(base);
    expect(result.migratedSessions).toEqual([FLEET_MASTER_DISK_SESSION_ID]);
    expect(result.retiredDuplicates).toEqual([FLEET_MASTER_SESSION_ID]);
    expect(fs.existsSync(path.join(base, SESSION_ROOT_DIR, FLEET_MASTER_DISK_SESSION_ID))).toBe(true);
  });
});
