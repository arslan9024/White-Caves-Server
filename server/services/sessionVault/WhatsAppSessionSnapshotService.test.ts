import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { WhatsAppSessionSnapshotService } from './WhatsAppSessionSnapshotService.js';

describe('WhatsAppSessionSnapshotService', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('encrypts and recovers healthy WhatsApp auth state', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-snap-'));
    tempDirs.push(dir);

    const service = new WhatsAppSessionSnapshotService(dir, 'test-secret-key');
    const authState = { creds: { me: { id: '971501234567@s.whatsapp.net' } }, keys: { a: 1 } };
    const meta = service.createSnapshot('session-971501234567', authState);

    const rawOnDisk = fs.readFileSync(meta.snapshotPath, 'utf8');
    expect(rawOnDisk).not.toContain('971501234567@s.whatsapp.net');

    const recovered = service.recoverLatestSnapshot('session-971501234567');
    expect(recovered).toEqual(authState);
  });

  it('detects loggedOut disconnect reason as urgent', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-snap-'));
    tempDirs.push(dir);
    const service = new WhatsAppSessionSnapshotService(dir, 'test-secret-key');

    expect(service.handleDisconnectReason('session-1', 'loggedOut')).toBe(true);
    expect(service.handleDisconnectReason('session-1', 'connectionClosed')).toBe(false);
  });
});
