import { describe, it, expect } from 'vitest';
import { verifyBackupMetadata } from './dbBackupVerify.fp.js';

describe('dbBackupVerify.fp — Daily DB Backup Verification', () => {
  const now = 1_700_000_000_000;

  it('validates non-empty, fresh backups and rejects empty or stale ones', () => {
    expect(verifyBackupMetadata(1024, now - 2 * 3_600_000, 26, now)).toEqual({ ok: true });
    expect(verifyBackupMetadata(0, now, 26, now)).toEqual({ ok: false, reason: 'BACKUP_EMPTY' });
    expect(verifyBackupMetadata(1024, now - 30 * 3_600_000, 26, now)).toEqual({ ok: false, reason: 'BACKUP_STALE_30H' });
  });
});
