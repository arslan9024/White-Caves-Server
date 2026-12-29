import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { PairingHandshakeGuard } from './pairingHandshakeGuard.js';
import { classifyPairingFailure } from './pairingFailureClassifier.service.js';
import { persistAuthBackupSnapshot, verifyAuthBackupSnapshot } from './pairingReadyBackup.js';
import { wireWhatsAppEngineEvents } from './whatsAppEngineEventWiring.js';
import { WhatsAppEngineStatus } from './whatsAppEngineTypes.js';

describe('WhatsApp Pairing Pipeline', () => {
  it('defers transient disconnect during AUTHENTICATED grace window and completes READY', () => {
    vi.useFakeTimers();
    try {
      const client = new EventEmitter();
      const guard = new PairingHandshakeGuard(60_000);
    let sessionActive = false;
    let clientAuthenticated = false;
    const onReady = vi.fn(() => {
      sessionActive = true;
    });
    const onDisconnected = vi.fn();
    const onAttemptReconnect = vi.fn();

    wireWhatsAppEngineEvents(client, {
      clientId: '971503869886',
      getClient: () => client,
      isSessionActive: () => sessionActive,
      isClientAuthenticated: () => clientAuthenticated,
      isShuttingDown: () => false,
      isAutoRestart: () => true,
      handshakeGuard: guard,
      onQr: vi.fn(),
      onCode: vi.fn(),
      onAuthenticated: () => {
        clientAuthenticated = true;
      },
      onReady,
      onAuthFailure: vi.fn(),
      onDisconnected,
      onMessage: vi.fn(async () => {}),
      onAttemptReconnect,
      setWatchdogStop: vi.fn(),
      stopWatchdog: vi.fn(),
    });

    client.emit('authenticated');
    expect(guard.isInGraceWindow()).toBe(true);

    // Mid-handshake transient disconnect while phone saves session name
    client.emit('disconnected', 'NAVIGATION');
    expect(onDisconnected).not.toHaveBeenCalled();
    expect(onAttemptReconnect).not.toHaveBeenCalled();

    // Phone finishes saving and client emits ready
    client.emit('ready');
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(sessionActive).toBe(true);
    expect(guard.isInGraceWindow()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('classifies rate-limit and 401 logout failures as fail-fast', () => {
    const rateLimit = classifyPairingFailure('Too many attempts. Try again later.');
    expect(rateLimit.kind).toBe('RATE_LIMIT');
    expect(rateLimit.shouldHaltReconnect).toBe(true);
    expect(rateLimit.targetStatus).toBe(WhatsAppEngineStatus.ERROR);

    const logout401 = classifyPairingFailure('401 logged_out');
    expect(logout401.kind).toBe('LOGOUT_401');
    expect(logout401.shouldHaltReconnect).toBe(true);
    expect(logout401.targetStatus).toBe(WhatsAppEngineStatus.UNPAIRED);
  });

  it('persists and verifies checksum-verified .wwebjs_auth_backups snapshot', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-backup-test-'));
    const sessionPath = path.join(tmpRoot, 'sessions');
    const backupsRoot = path.join(tmpRoot, '.wwebjs_auth_backups');
    const clientSessionDir = path.join(sessionPath, 'session-971503869886');
    fs.mkdirSync(clientSessionDir, { recursive: true });
    fs.writeFileSync(path.join(clientSessionDir, 'creds.json'), '{"me":"971503869886"}', 'utf-8');

    const manifest = persistAuthBackupSnapshot('971503869886', sessionPath, backupsRoot);
    expect(manifest).not.toBeNull();
    expect(manifest?.fileCount).toBe(1);

    const verified = verifyAuthBackupSnapshot('971503869886', backupsRoot);
    expect(verified.valid).toBe(true);
    expect(verified.manifest?.overallSha256).toBe(manifest?.overallSha256);

    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });
});
