import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FleetReconnectService } from './fleetReconnect.service.js';
import { FLEET_RUNTIME_STATES } from './fleetReconnect.constants.js';
import { reconcileSimRuntimeState } from './sessionLockCleaner.service.js';

describe('FleetReconnectService & sessionLockCleaner', () => {
  it('reconciles DB PAIRED + dead socket to PAIRED_STALE', () => {
    expect(
      reconcileSimRuntimeState({
        dbPaired: true,
        liveSocketReady: false,
        phoneUnlinked: false,
      }),
    ).toBe(FLEET_RUNTIME_STATES.PAIRED_STALE);
  });

  it('cleans stale SingletonLock and transitions to READY with vault snapshot', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-fleet-'));
    const phoneDigits = '971505110636';
    const sessionDir = path.join(tmpRoot, `session-${phoneDigits}`);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), '12345');

    const svc = new FleetReconnectService();
    const res = await svc.reconnectSim(phoneDigits, tmpRoot, {
      closeBrowser: async () => undefined,
      reinitialize: async () => ({ ready: true, phoneUnlinked: false }),
      snapshotVault: async () => true,
    });

    expect(res.phoneDigits).toBe(phoneDigits);
    expect(res.state).toBe(FLEET_RUNTIME_STATES.READY);
    expect(res.vaultSnapshotted).toBe(true);
    expect(res.cleanedLocks.length).toBe(1);
    expect(fs.existsSync(path.join(sessionDir, 'SingletonLock'))).toBe(false);
  });

  it('transitions cleanly to AUTH_EXPIRED when phone Linked Device is revoked', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-fleet-'));
    const svc = new FleetReconnectService();
    const res = await svc.reconnectSim('971505110636', tmpRoot, {
      reinitialize: async () => ({ ready: false, phoneUnlinked: true }),
    });

    expect(res.state).toBe(FLEET_RUNTIME_STATES.AUTH_EXPIRED);
    expect(res.pairingRequired).toBe(true);
  });
});
