import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./hygiene/chromiumProcessGuard.service.js', () => ({
  chromiumProcessGuardService: {
    cleanAndVerifySessionLocks: vi.fn(async () => ({ ok: true, terminatedPids: [], remainingLocks: [] })),
    terminateOrphanedChromiumForSession: vi.fn(async () => []),
  },
}));

vi.mock('./windowsChromeReaper.service.js', () => ({
  windowsChromeReaper: {
    reapAndUnlock: vi.fn(async (canonicalFolderName: string) => ({
      canonicalFolderName,
      killedPids: [],
      unlocked: true,
      attempts: 0,
    })),
  },
}));

vi.mock('./sessionRecovery.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./sessionRecovery.service.js')>();
  return {
    ...actual,
    terminateOrphanedChromiumForSession: vi.fn(() => []),
  };
});
import {
  cleanStaleChromiumLocks,
  maskSimPhone,
  sortFleetSimsMasterFirst,
} from './fleetLockHygieneIo.service.js';
import { verifyAndRestoreSessionVault } from './sessionRecovery.service.js';
import { writeSnapshotSha256Atomic } from './sessionVaultIntegrity.service.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  FleetBootOrchestratorService,
  type FleetBootSimEntry,
} from './FleetBootOrchestrator.service.js';

describe('FleetBootOrchestrator & Lock/Vault Hygiene', () => {
  let tmpRoot: string;
  let authDir: string;
  let backupDir: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-fleet-boot-'));
    authDir = path.join(tmpRoot, '.wwebjs_auth');
    backupDir = path.join(tmpRoot, '.wwebjs_auth_backups');
    fs.mkdirSync(authDir, { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('masks phone numbers to ***XXXX per AEG-043-P', () => {
    expect(maskSimPhone('+971505760056')).toBe('***0056');
    expect(maskSimPhone('971505110636')).toBe('***0636');
  });

  it('cleanStaleChromiumLocks removes SingletonLock, SingletonCookie, and SingletonSocket', () => {
    const phoneDigits = FLEET_MASTER_PHONE_DIGITS;
    const sessionDir = path.join(authDir, `session-${phoneDigits}`);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), '1234');
    fs.writeFileSync(path.join(sessionDir, 'SingletonCookie'), 'abcd');
    fs.writeFileSync(path.join(sessionDir, 'SingletonSocket'), 'sock');

    const res = cleanStaleChromiumLocks(authDir, phoneDigits);
    expect(res.maskedPhone).toBe('***0056');
    expect(res.removed).toEqual(
      expect.arrayContaining(['SingletonLock', 'SingletonCookie', 'SingletonSocket']),
    );
    expect(fs.existsSync(path.join(sessionDir, 'SingletonLock'))).toBe(false);
  });

  it('sortFleetSimsMasterFirst places Primary Master before secondary lines', () => {
    const sims: FleetBootSimEntry[] = [
      { phoneDigits: '971505110636', phoneNumber: '+971505110636', isPrimaryMaster: false },
      { phoneDigits: FLEET_MASTER_PHONE_DIGITS, phoneNumber: '+971505760056', isPrimaryMaster: true },
      { phoneDigits: '971559156636', phoneNumber: '+971559156636', isPrimaryMaster: false },
    ];
    const sorted = sortFleetSimsMasterFirst(sims);
    expect(sorted[0].phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
  });

  it('verifyAndRestoreSessionVault restores missing live session from valid SHA-256 backup', () => {
    const phoneDigits = FLEET_MASTER_PHONE_DIGITS;
    const simBackup = path.join(backupDir, phoneDigits);
    fs.mkdirSync(path.join(simBackup, 'Default', 'Local Storage'), { recursive: true });
    fs.mkdirSync(path.join(simBackup, 'Default', 'IndexedDB'), { recursive: true });
    fs.writeFileSync(path.join(simBackup, 'Default', 'Local Storage', 'data.ldb'), 'vault-ok');
    writeSnapshotSha256Atomic(simBackup, phoneDigits);

    const res = verifyAndRestoreSessionVault(authDir, backupDir, phoneDigits);
    expect(res.restored).toBe(true);
    expect(res.reason).toBe('RESTORED_FROM_VAULT');
    expect(
      fs.existsSync(path.join(authDir, `session-${phoneDigits}`, 'Default', 'Local Storage', 'data.ldb')),
    ).toBe(true);
  });

  it('boots Master line first, emits masked progress events, and handles NEEDS_PAIRING fallback', async () => {
    const bootOrder: string[] = [];
    const emitted: Array<{ event: string; payload: { maskedPhone?: string; stage?: string } }> = [];

    const orchestrator = new FleetBootOrchestratorService({
      authDir,
      backupDir,
      staggerDelayMs: 0,
      maxRetries: 1,
      sleep: async () => {},
      listActiveSims: async () => [
        { phoneDigits: '971505110636', phoneNumber: '+971505110636', isPrimaryMaster: false },
        { phoneDigits: FLEET_MASTER_PHONE_DIGITS, phoneNumber: '+971505760056', isPrimaryMaster: true },
      ],
      connectSim: async (sim) => {
        bootOrder.push(sim.phoneDigits);
        return sim.isPrimaryMaster ? 'READY' : 'NEEDS_PAIRING';
      },
      emitSocketEvent: (event, payload) => {
        emitted.push({ event, payload: payload as { maskedPhone?: string; stage?: string } });
      },
    });

    const summary = await orchestrator.bootAllFleetSimsOnStartup();
    expect(bootOrder).toEqual([FLEET_MASTER_PHONE_DIGITS, '971505110636']);
    expect(summary).toEqual({ total: 2, ready: 1, needsPairing: 1 });
    expect(
      emitted.some(
        (e) =>
          e.event === 'whatsapp:fleet:boot-progress' &&
          e.payload.maskedPhone === '***0056' &&
          e.payload.stage === 'READY',
      ),
    ).toBe(true);
    expect(
      emitted.some(
        (e) =>
          e.event === 'whatsapp:fleet:boot-progress' &&
          e.payload.maskedPhone === '***0636' &&
          e.payload.stage === 'NEEDS_PAIRING',
      ),
    ).toBe(true);
  });
});
