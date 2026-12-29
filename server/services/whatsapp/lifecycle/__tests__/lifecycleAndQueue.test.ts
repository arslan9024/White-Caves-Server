// ============================================================================
// FILE: server/services/whatsapp/lifecycle/__tests__/lifecycleAndQueue.test.ts
// AEGIS V6.0 | Vitest Suite: Puppeteer Hardening, Post-Pairing, Vault & Queue
// ============================================================================

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildHardenedPuppeteerOptions,
  HARDENED_CHROMIUM_ARGS,
  PUPPETEER_LAUNCH_TIMEOUT_MS,
  PUPPETEER_PROTOCOL_TIMEOUT_MS,
} from '../puppeteerLaunchConfig.fp.js';
import {
  computePostPairingStage,
  READY_STABILITY_WINDOW_MS,
  verifyLocalAuthArtifacts,
} from '../postPairingStabilizer.service.js';
import { SessionSnapshotVaultService } from '../sessionSnapshotVault.service.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../../fleet.constants.js';
import {
  SimHydrationQueueService,
  type SimQueueTelemetryEvent,
} from '../simHydrationQueue.service.js';

describe('buildHardenedPuppeteerOptions', () => {
  it('includes all anti-throttling flags and protocolTimeout >= 120_000', () => {
    const opts = buildHardenedPuppeteerOptions({
      executablePath: '/usr/bin/chromium',
      userDataDir: '/tmp/wa-profile',
    });

    expect(opts.headless).toBe(true);
    expect(opts.protocolTimeout).toBeGreaterThanOrEqual(120_000);
    expect(opts.protocolTimeout).toBe(PUPPETEER_PROTOCOL_TIMEOUT_MS);
    expect(opts.timeout).toBe(PUPPETEER_LAUNCH_TIMEOUT_MS);
    expect(opts.executablePath).toBe('/usr/bin/chromium');
    expect(opts.userDataDir).toBe('/tmp/wa-profile');

    for (const flag of HARDENED_CHROMIUM_ARGS) {
      expect(opts.args).toContain(flag);
    }
    expect(opts.args).toContain('--disable-background-timer-throttling');
    expect(opts.args).toContain('--disable-renderer-backgrounding');
    expect(opts.args).toContain('--disable-ipc-flooding-protection');
  });
});

describe('postPairingStabilizer.fp', () => {
  it('transitions SYNCING -> PERSISTING_SESSION -> READY based on artifacts & stability window', () => {
    expect(computePostPairingStage(false, false, false, 0)).toBe('SYNCING');
    expect(computePostPairingStage(true, false, false, 0)).toBe('SYNCING');
    expect(computePostPairingStage(true, true, false, 15_000)).toBe('PERSISTING_SESSION');
    expect(computePostPairingStage(true, true, true, READY_STABILITY_WINDOW_MS - 1)).toBe(
      'PERSISTING_SESSION',
    );
    expect(computePostPairingStage(true, true, true, READY_STABILITY_WINDOW_MS)).toBe('READY');
  });

  it('verifies non-empty Default/IndexedDB and Default/Local Storage directories', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-auth-check-'));
    try {
      const missing = await verifyLocalAuthArtifacts(tmpDir);
      expect(missing.ok).toBe(false);

      await fs.mkdir(path.join(tmpDir, 'Default', 'IndexedDB'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'Default', 'Local Storage'), { recursive: true });
      await fs.writeFile(path.join(tmpDir, 'Default', 'IndexedDB', '000003.log'), 'data');
      await fs.writeFile(path.join(tmpDir, 'Default', 'Local Storage', 'LOCK'), '');

      const valid = await verifyLocalAuthArtifacts(tmpDir);
      expect(valid.ok).toBe(true);
      expect(valid.hasIndexedDb).toBe(true);
      expect(valid.hasLocalStorage).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('SessionSnapshotVaultService', () => {
  it('snapshots valid master artifacts and restores when live master is corrupted', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-vault-'));
    const masterDir = path.join(root, FLEET_MASTER_SESSION_ID);
    const snapshotDir = path.join(root, 'session-master-verified');

    try {
      await fs.mkdir(path.join(masterDir, 'Default', 'IndexedDB'), { recursive: true });
      await fs.mkdir(path.join(masterDir, 'Default', 'Local Storage'), { recursive: true });
      await fs.writeFile(path.join(masterDir, 'Default', 'IndexedDB', 'db.log'), 'ok');
      await fs.writeFile(path.join(masterDir, 'Default', 'Local Storage', 'ls.log'), 'ok');
      await fs.writeFile(path.join(masterDir, 'SingletonLock'), 'lock');

      const vault = new SessionSnapshotVaultService(masterDir, snapshotDir);
      const snapRes = await vault.snapshotVerifiedMaster();
      expect(snapRes.ok).toBe(true);
      expect(snapRes.status).toBe('SNAPSHOT_SAVED');

      // SingletonLock should be excluded from snapshot
      await expect(fs.access(path.join(snapshotDir, 'SingletonLock'))).rejects.toThrow();

      // Corrupt live master
      await fs.rm(path.join(masterDir, 'Default', 'IndexedDB'), { recursive: true, force: true });
      const restoreRes = await vault.restoreMasterIfCorrupted();
      expect(restoreRes.ok).toBe(true);
      expect(restoreRes.status).toBe('RESTORED_FROM_VAULT');

      const recheck = await verifyLocalAuthArtifacts(masterDir);
      expect(recheck.ok).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe('SimHydrationQueueService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strictly blocks Priority 1 secondary SIMs until master finishes hydrating', async () => {
    const queue = new SimHydrationQueueService(0);
    const events: SimQueueTelemetryEvent[] = [];
    const executionOrder: string[] = [];
    queue.setEmitter((ev) => events.push(ev));

    // Enqueue secondary SIMs before master
    const p1 = queue.enqueue('971505110636', 1, async () => {
      executionOrder.push('971505110636');
    });
    const p2 = queue.enqueue('971563616136', 1, async () => {
      executionOrder.push('971563616136');
    });

    // Neither secondary SIM should have executed yet
    await new Promise((r) => setTimeout(r, 20));
    expect(executionOrder).toEqual([]);

    // Enqueue master with Priority 0
    const pMaster = queue.enqueue(FLEET_MASTER_PHONE_DIGITS, 0, async () => {
      executionOrder.push(FLEET_MASTER_PHONE_DIGITS);
    });

    await Promise.all([pMaster, p1, p2]);
    expect(executionOrder).toEqual([FLEET_MASTER_PHONE_DIGITS, '971505110636', '971563616136']);
    expect(events.some((e) => e.status === 'QUEUED_BEHIND_MASTER')).toBe(true);
    expect(events.some((e) => e.status === 'LAUNCHING' && e.phoneDigits === FLEET_MASTER_PHONE_DIGITS)).toBe(true);
  });
});
