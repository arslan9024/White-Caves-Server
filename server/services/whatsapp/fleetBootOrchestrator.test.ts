import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanStaleChromiumLocks,
  maskSimPhone,
  sortFleetSimsMasterFirst,
} from './fleetLockHygieneIo.service.js';
import { verifyAndRestoreSessionVault } from './sessionRecovery.service.js';
import { writeSnapshotSha256Atomic } from './sessionVaultIntegrity.service.js';
import {
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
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

  it('masks SIM phone numbers to ***XXXX per AEG-043-P', () => {
    expect(maskSimPhone('+971505760056')).toBe('***0056');
    expect(maskSimPhone('971505110636')).toBe('***0636');
  });

  it('cleanStaleChromiumLocks removes SingletonLock, SingletonCookie, and SingletonSocket', () => {
    const simId = FLEET_MASTER_PHONE_DIGITS;
    const sessionDir = path.join(authDir, `session-${simId}`);
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), '1234');
    fs.writeFileSync(path.join(sessionDir, 'SingletonCookie'), 'abcd');
    fs.writeFileSync(path.join(sessionDir, 'SingletonSocket'), 'sock');

    const res = cleanStaleChromiumLocks(authDir, simId);
    expect(res.maskedSimId).toBe('***0056');
    expect(res.removed).toEqual(
      expect.arrayContaining(['SingletonLock', 'SingletonCookie', 'SingletonSocket']),
    );
    expect(fs.existsSync(path.join(sessionDir, 'SingletonLock'))).toBe(false);
  });

  it('sortFleetSimsMasterFirst places Primary Master SIM before secondary SIMs', () => {
    const sims: FleetBootSimEntry[] = [
      { simId: '971505110636', phoneNumber: '+971505110636', isPrimaryMaster: false },
      { simId: FLEET_MASTER_PHONE_DIGITS, phoneNumber: '+971505760056', isPrimaryMaster: true },
      { simId: '971559156636', phoneNumber: '+971559156636', isPrimaryMaster: false },
    ];
    const sorted = sortFleetSimsMasterFirst(sims);
    expect(sorted[0].simId).toBe(FLEET_MASTER_PHONE_DIGITS);
  });

  it('verifyAndRestoreSessionVault restores missing live session from valid SHA-256 backup', () => {
    const simId = FLEET_MASTER_PHONE_DIGITS;
    const simBackup = path.join(backupDir, simId);
    fs.mkdirSync(path.join(simBackup, 'Default', 'Local Storage'), { recursive: true });
    fs.mkdirSync(path.join(simBackup, 'Default', 'IndexedDB'), { recursive: true });
    fs.writeFileSync(path.join(simBackup, 'Default', 'Local Storage', 'data.ldb'), 'vault-ok');
    writeSnapshotSha256Atomic(simBackup, simId);

    const res = verifyAndRestoreSessionVault(authDir, backupDir, simId);
    expect(res.restored).toBe(true);
    expect(res.reason).toBe('RESTORED_FROM_VAULT');
    expect(
      fs.existsSync(path.join(authDir, `session-${simId}`, 'Default', 'Local Storage', 'data.ldb')),
    ).toBe(true);
  });

  it('boots Master SIM first, emits masked progress events, and handles NEEDS_PAIRING fallback', async () => {
    const bootOrder: string[] = [];
    const emitted: Array<{ event: string; payload: any }> = [];

    const orchestrator = new FleetBootOrchestratorService({
      authDir,
      backupDir,
      staggerDelayMs: 0,
      maxRetries: 1,
      sleep: async () => {},
      listActiveSims: async () => [
        { simId: '971505110636', phoneNumber: '+971505110636', isPrimaryMaster: false },
        { simId: FLEET_MASTER_PHONE_DIGITS, phoneNumber: '+971505760056', isPrimaryMaster: true },
      ],
      connectSim: async (sim) => {
        bootOrder.push(sim.simId);
        return sim.isPrimaryMaster ? 'READY' : 'NEEDS_PAIRING';
      },
      emitSocketEvent: (event, payload) => {
        emitted.push({ event, payload });
      },
    });

    const summary = await orchestrator.bootAllFleetSimsOnStartup();
    expect(bootOrder).toEqual([FLEET_MASTER_PHONE_DIGITS, '971505110636']);
    expect(summary).toEqual({ total: 2, ready: 1, needsPairing: 1 });
    expect(
      emitted.some(
        (e) =>
          e.event === 'whatsapp:fleet:boot-progress' &&
          e.payload.maskedSimId === '***0056' &&
          e.payload.stage === 'READY',
      ),
    ).toBe(true);
    expect(
      emitted.some(
        (e) =>
          e.event === 'whatsapp:fleet:boot-progress' &&
          e.payload.maskedSimId === '***0636' &&
          e.payload.stage === 'NEEDS_PAIRING',
      ),
    ).toBe(true);
  });
});
