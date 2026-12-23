import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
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
    expect(resolveSessionFolder('session-master', base)).toBe(
      path.join(path.resolve(base), SESSION_ROOT_DIR, 'session-971505760056'),
    );
    expect(resolveBackupFolder('session-master', base)).toBe(
      path.join(path.resolve(base), BACKUP_ROOT_DIR, 'session-971505760056'),
    );
    expect(resolveQuarantineFolder('session-master', 12345, base)).toBe(
      path.join(path.resolve(base), QUARANTINE_ROOT_DIR, 'session-971505760056-12345'),
    );
    expect(resolveRetiredFolder('session-master', 12345, base)).toBe(
      path.join(path.resolve(base), RETIRED_ROOT_DIR, 'session-master-12345'),
    );
  });

  it('auto-migrates stray .wwebjs_auth/session-* folders and retires duplicates', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-migrate-'));
    tempDirs.push(base);

    const legacyRoot = path.join(base, LEGACY_WWEBJS_DIR);
    fs.mkdirSync(path.join(legacyRoot, 'session-master'), { recursive: true });
    fs.mkdirSync(path.join(legacyRoot, 'session-971505760056'), { recursive: true });

    // Pre-existing session-master in .linda-sessions should cause the legacy one to be retired
    fs.mkdirSync(path.join(base, SESSION_ROOT_DIR, 'session-master'), { recursive: true });

    const result = migrateLegacyWwebjsAuthDirs(base);
    expect(result.migratedSessions).toEqual(['session-971505760056']);
    expect(result.retiredDuplicates).toEqual(['session-master']);
    expect(fs.existsSync(path.join(base, SESSION_ROOT_DIR, 'session-971505760056'))).toBe(true);
  });
});
