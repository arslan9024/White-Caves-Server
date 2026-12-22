import express from 'express';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCanonicalSimSnapshot,
  parseSha256DigestFile,
  verifyAndRestoreCanonicalSimSnapshot,
} from './fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { FleetSessionQuarantineService } from './fleetSessionQuarantine.service.js';
import { fleetSimCrudService } from './fleetSimCrud.service.js';
import { UNDER_REVIEW_RESERVED_DIGITS } from './fleetRoles.constants.js';
import { FleetBootOrchestratorService } from '../FleetBootOrchestrator.service.js';
import {
  PAIRING_SINGLE_ATTEMPT_POLICY,
  PairingHandshakeService,
  SimUnderReviewError,
} from '../pairingHandshake.service.js';
import { persistCanonicalReadySnapshot } from '../engine/pairingReadyBackup.js';
import { createWhatsappFleetSimsRouter } from '../../../routes/whatsappFleetSims.routes.js';
import { createWhatsappFleetPairRouter } from '../../../routes/whatsappFleetPair.routes.js';
import type { FleetReconnectQueueService } from './fleetReconnectQueue.service.js';

const localAuthCalls: Array<{ clientId: string; dataPath: string }> = [];
const mockClientOptions: Array<Record<string, unknown>> = [];
let mockInitializeImpl: () => Promise<void> = async () => {};

vi.mock('whatsapp-web.js', async () => {
  const { EventEmitter: NodeEventEmitter } = await import('node:events');
  class MockLocalAuth {
    constructor(opts: { clientId: string; dataPath: string }) {
      localAuthCalls.push(opts);
    }
  }
  class MockClient extends NodeEventEmitter {
    constructor(opts: Record<string, unknown>) {
      super();
      mockClientOptions.push(opts);
    }
    async initialize(): Promise<void> {
      return mockInitializeImpl();
    }
    async requestPairingCode(): Promise<string> {
      return 'ABCD-1234';
    }
    async destroy(): Promise<void> {}
  }
  return { default: { Client: MockClient, LocalAuth: MockLocalAuth }, Client: MockClient, LocalAuth: MockLocalAuth };
});

describe('M3: Single-Attempt Pairing, Atomic .sha256 Snapshots, Quarantine & UNDER_REVIEW Isolation', () => {
  const tempDirs: string[] = [];

  beforeEach(async () => {
    fleetRolePolicyService.resetForTests();
    localAuthCalls.length = 0;
    mockClientOptions.length = 0;
    mockInitializeImpl = async () => {};
    await fleetRolePolicyService.ensureBootstrapped();
  });

  afterEach(() => {
    fleetRolePolicyService.setPoolConfigPathForTests(undefined);
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTmpRoots(): { root: string; authRoot: string; backupsRoot: string; configPath: string } {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-m3-'));
    tempDirs.push(root);
    const authRoot = path.join(root, '.wwebjs_auth');
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    const configPath = path.join(root, 'whatsapp-accounts.json');
    fs.mkdirSync(authRoot, { recursive: true });
    fs.mkdirSync(backupsRoot, { recursive: true });
    fleetRolePolicyService.setPoolConfigPathForTests(configPath);
    return { root, authRoot, backupsRoot, configPath };
  }

  it('creates atomic .tar.gz + .tar.gz.sha256 excluding locks/caches and updates snapshotSha256', async () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const simDir = path.join(authRoot, 'session-sim-0');
    fs.mkdirSync(path.join(simDir, 'Default', 'Local Storage'), { recursive: true });
    fs.mkdirSync(path.join(simDir, 'Default', 'Cache'), { recursive: true });
    fs.writeFileSync(path.join(simDir, 'Default', 'Local Storage', 'level.ldb'), 'auth-data');
    fs.writeFileSync(path.join(simDir, 'Default', 'Cache', 'junk.bin'), 'cache-junk');
    fs.writeFileSync(path.join(simDir, 'SingletonLock'), 'stale-lock');

    const res = persistCanonicalReadySnapshot('sim-0', authRoot, backupsRoot);
    expect(res).not.toBeNull();
    expect(res?.ok).toBe(true);
    expect(res?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fs.existsSync(path.join(backupsRoot, 'sim-0.tar.gz'))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, 'sim-0.tar.gz.sha256'))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, 'sim-0.tar.gz.tmp'))).toBe(false);

    const sidecar = fs.readFileSync(path.join(backupsRoot, 'sim-0.tar.gz.sha256'), 'utf8');
    expect(parseSha256DigestFile(sidecar)).toBe(res?.sha256);

    // Verify restore into a wiped authRoot strips locks & preserves auth data (without Cache/SingletonLock)
    fs.rmSync(simDir, { recursive: true, force: true });
    const restored = verifyAndRestoreCanonicalSimSnapshot({ simIndex: 0, authRoot, backupsRoot });
    expect(restored.status).toBe('RESTORED');
    expect(restored.restored).toBe(true);
    expect(fs.existsSync(path.join(simDir, 'Default', 'Local Storage', 'level.ldb'))).toBe(true);
    expect(fs.existsSync(path.join(simDir, 'SingletonLock'))).toBe(false);
    expect(fs.existsSync(path.join(simDir, 'Default', 'Cache', 'junk.bin'))).toBe(false);
  });

  it('quarantines mismatched or missing .sha256 archives before extraction with zero retries', () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const simDir = path.join(authRoot, 'session-sim-2');
    fs.mkdirSync(path.join(simDir, 'Default'), { recursive: true });
    fs.writeFileSync(path.join(simDir, 'Default', 'creds.json'), '{"ok":true}');

    const created = createCanonicalSimSnapshot({ simIndex: 2, authRoot, backupsRoot });
    expect(created.ok).toBe(true);

    // Tamper with .sha256 sidecar and remove live dir to prove it is NOT extracted
    fs.writeFileSync(path.join(backupsRoot, 'sim-2.tar.gz.sha256'), `${'0'.repeat(64)}  sim-2.tar.gz\n`);
    fs.rmSync(simDir, { recursive: true, force: true });

    const events: Array<{ simId: string; tier: string; detail: string }> = [];
    const restoreRes = verifyAndRestoreCanonicalSimSnapshot({
      simIndex: 2,
      authRoot,
      backupsRoot,
      nowMs: 1700000123,
      onRecoveryEvent: (ev) => events.push(ev),
    });

    expect(restoreRes.status).toBe('QUARANTINED');
    expect(restoreRes.restored).toBe(false);
    expect(fs.existsSync(simDir)).toBe(false);
    expect(fs.existsSync(path.join(backupsRoot, 'sim-2.tar.gz'))).toBe(false);
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', 'sim-2-1700000123.tar.gz'))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', 'sim-2-1700000123.tar.gz.sha256'))).toBe(true);
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', 'sim-2-1700000123.quarantine.json'))).toBe(true);
    expect(events).toEqual([{ simId: 'sim-2', tier: 'FAILED', detail: 'SHA256_MISMATCH_QUARANTINED' }]);
  });

  it('keeps UNDER_REVIEW SIMs strictly read-only across snapshot, boot, pairing, and quarantine', async () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const reviewDigits = UNDER_REVIEW_RESERVED_DIGITS[0];
    const reviewDir = path.join(authRoot, `session-${reviewDigits}`);
    fs.mkdirSync(reviewDir, { recursive: true });
    fs.writeFileSync(path.join(reviewDir, 'sentinel.txt'), 'preserve-me');

    const snapSkip = createCanonicalSimSnapshot({
      simIndex: 11,
      authRoot,
      backupsRoot,
      isUnderReview: true,
    });
    expect(snapSkip.skipped).toBe(true);
    expect(snapSkip.reason).toBe('UNDER_REVIEW_READ_ONLY');
    expect(fs.existsSync(path.join(backupsRoot, 'sim-11.tar.gz'))).toBe(false);

    const restoreSkip = verifyAndRestoreCanonicalSimSnapshot({
      simIndex: 11,
      authRoot,
      backupsRoot,
      isUnderReview: true,
    });
    expect(restoreSkip.status).toBe('SKIPPED_UNDER_REVIEW');
    expect(restoreSkip.restored).toBe(false);

    const quarantine = new FleetSessionQuarantineService(authRoot, undefined, backupsRoot);
    const qRes = await quarantine.quarantineExpiredSession(reviewDigits, 'expired');
    expect(qRes.quarantined).toBe(false);
    expect(qRes.reason).toBe('UNDER_REVIEW_READ_ONLY');
    expect(fs.existsSync(path.join(reviewDir, 'sentinel.txt'))).toBe(true);

    const handshake = new PairingHandshakeService(authRoot, backupsRoot);
    await expect(
      handshake.startHandshake({
        simId: 'sim-11',
        digits: reviewDigits,
        method: 'code',
        forceFreshPair: false,
      }),
    ).rejects.toThrowError(SimUnderReviewError);
    expect(localAuthCalls).toHaveLength(0);
  });

  it('enforces single-attempt LocalAuth sim-<N> pairing and emits ERROR on pre-qr failure with zero retries', async () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const handshake = new PairingHandshakeService(authRoot, backupsRoot);
    const emitted: Array<{ event: string; payload: Record<string, unknown> }> = [];
    let initCount = 0;

    mockInitializeImpl = async () => {
      initCount += 1;
      throw new Error('429 Too many attempts');
    };

    await expect(
      handshake.startHandshake({
        simId: 'session-sim-4',
        digits: '971509876543',
        method: 'code',
        forceFreshPair: false,
        emitSocket: (event, payload) => emitted.push({ event, payload: payload as Record<string, unknown> }),
      }),
    ).rejects.toThrowError(/rate-limited/i);

    expect(initCount).toBe(1);
    expect(localAuthCalls[0]).toEqual({ clientId: 'sim-4', dataPath: authRoot });
    expect(mockClientOptions[0]?.maxReconnectAttempts).toBe(PAIRING_SINGLE_ATTEMPT_POLICY.maxReconnectAttempts);
    expect(mockClientOptions[0]?.autoRestart).toBe(false);
    expect(
      emitted.some((e) => e.event === 'whatsapp:fleet:pairing' && e.payload.status === 'ERROR' && e.payload.simId === 'sim-4'),
    ).toBe(true);
  });

  it('boots once in FleetBootOrchestrator, quarantines bad archive to NEEDS_PAIRING without retries, and skips UNDER_REVIEW', async () => {
    const { authRoot, backupsRoot } = makeTmpRoots();
    const simDir = path.join(authRoot, 'session-sim-3');
    fs.mkdirSync(path.join(simDir, 'Default'), { recursive: true });
    fs.writeFileSync(path.join(simDir, 'Default', 'creds.json'), '{}');
    createCanonicalSimSnapshot({ simIndex: 3, authRoot, backupsRoot });
    fs.writeFileSync(path.join(backupsRoot, 'sim-3.tar.gz.sha256'), 'bad-digest\n');

    let connectAttempts = 0;
    const emitted: Array<{ event: string; payload: Record<string, unknown> }> = [];

    const orchestrator = new FleetBootOrchestratorService({
      authDir: authRoot,
      backupDir: backupsRoot,
      staggerDelayMs: 0,
      maxRetries: 5, // Ignored under TURING-HARDWARE-FAILFAST-020 single-attempt invariant
      sleep: async () => {},
      listActiveSims: async () => [
        { simId: 'sim-3', phoneNumber: '+971503333333' },
        { simId: 'sim-11', phoneNumber: `+${UNDER_REVIEW_RESERVED_DIGITS[0]}`, underReview: true },
      ],
      connectSim: async () => {
        connectAttempts += 1;
        return 'READY';
      },
      emitSocketEvent: (event, payload) => emitted.push({ event, payload: payload as Record<string, unknown> }),
    });

    const summary = await orchestrator.bootAllFleetSimsOnStartup();
    expect(summary).toEqual({ total: 1, ready: 0, needsPairing: 1 });
    expect(connectAttempts).toBe(0);
    expect(
      emitted.some(
        (e) =>
          e.event === 'whatsapp:session:recovery' &&
          e.payload.tier === 'FAILED' &&
          e.payload.detail === 'SHA256_MISMATCH_QUARANTINED',
      ),
    ).toBe(true);
  });

  it('allocates canonical sim-<N> on POST /sims, locks sim-0 & UNDER_REVIEW on DELETE/pair, and registers PENDING/HUNTER', async () => {
    const { authRoot, backupsRoot, configPath } = makeTmpRoots();
    const app = express();
    app.use(express.json());
    const noopQueue = {
      reconnectAllDisconnected: async () => ({ processed: [], skipped: [] }),
    } as unknown as FleetReconnectQueueService;
    app.use('/api/whatsapp/fleet/sims', createWhatsappFleetSimsRouter({ authRoot, backupsRoot, configPath }));
    app.use('/api/whatsapp/fleet', createWhatsappFleetPairRouter(noopQueue, { authRoot, backupsRoot }));

    const addRes = await request(app)
      .post('/api/whatsapp/fleet/sims')
      .send({ phoneNumber: '+971504445566', label: 'New Hunter' });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data.simId).toMatch(/^sim-\d+$/);
    expect(addRes.body.data.approvalStatus).toBe('PENDING');
    expect(addRes.body.data.roleTier).toBe('HUNTER');
    expect(addRes.body.data.maskedMsisdn).toBe('***5566');
    const createdSimId = addRes.body.data.simId as string;
    expect(fs.existsSync(path.join(authRoot, `session-${createdSimId}`))).toBe(true);

    const delMaster = await request(app).delete('/api/whatsapp/fleet/sims/sim-0');
    expect(delMaster.status).toBe(403);
    expect(delMaster.body.code).toBe('SOVEREIGN_MASTER_LOCKED');

    const delReview = await request(app).delete(`/api/whatsapp/fleet/sims/${UNDER_REVIEW_RESERVED_DIGITS[0]}`);
    expect(delReview.status).toBe(409);
    expect(delReview.body.code).toBe('SIM_UNDER_REVIEW');

    const pairReview = await request(app)
      .post(`/api/whatsapp/fleet/${UNDER_REVIEW_RESERVED_DIGITS[0]}/pair`)
      .send({ method: 'qr' });
    expect(pairReview.status).toBe(409);
    expect(pairReview.body.code).toBe('SIM_UNDER_REVIEW');

    const delCreated = await request(app).delete(`/api/whatsapp/fleet/sims/${createdSimId}`);
    expect(delCreated.status).toBe(200);
    expect(delCreated.body.data.removed).toBe(true);
    expect(fs.existsSync(path.join(authRoot, `session-${createdSimId}`))).toBe(false);

    // Ensure fleetSimCrudService direct add/delete respects isolated configPath cleanly
    const directRes = await fleetSimCrudService.deleteSim('sim-0', { authRoot, backupsRoot, configPath });
    expect(directRes.statusCode).toBe(403);
    expect(directRes.code).toBe('SOVEREIGN_MASTER_LOCKED');
  });

  it('quarantines corrupt tar.gz with matching sha256, skips UNDER_REVIEW even when flag omitted, and avoids sim-11 collision in sync addSim', () => {
    const { authRoot, backupsRoot, configPath } = makeTmpRoots();
    const corruptBytes = Buffer.from('CORRUPT_ARCHIVE_BYTES');
    const corruptSha = createHash('sha256').update(corruptBytes).digest('hex');
    fs.writeFileSync(path.join(backupsRoot, 'sim-7.tar.gz'), corruptBytes);
    fs.writeFileSync(path.join(backupsRoot, 'sim-7.tar.gz.sha256'), `${corruptSha}  sim-7.tar.gz\n`);

    const restoreCorrupt = verifyAndRestoreCanonicalSimSnapshot({ simIndex: 7, authRoot, backupsRoot, nowMs: 1700000999 });
    expect(restoreCorrupt.status).toBe('QUARANTINED');
    expect(restoreCorrupt.reason).toBe('CORRUPT_ARCHIVE_EXTRACTION_FAILED');
    expect(fs.existsSync(path.join(backupsRoot, '.quarantine', 'sim-7-1700000999.tar.gz'))).toBe(true);

    // Defense-in-depth: sim-11 is UNDER_REVIEW in policy store even if isUnderReview is omitted
    const reviewDir = path.join(authRoot, 'session-sim-11');
    fs.mkdirSync(reviewDir, { recursive: true });
    fs.writeFileSync(path.join(reviewDir, 'creds.json'), '{}');
    const snapOmitted = createCanonicalSimSnapshot({ simIndex: 11, authRoot, backupsRoot });
    expect(snapOmitted.skipped).toBe(true);
    expect(snapOmitted.reason).toBe('UNDER_REVIEW_READ_ONLY');

    // Sync addSim avoids sim-11 collision even when sim-10 exists in config
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        accounts: [
          {
            id: 'sim-10',
            simIndex: 10,
            phoneNumber: '+971501111110',
            sessionId: 'session-sim-10',
            displayName: 'Hunter 10',
            role: 'servant',
            simTier: 'HUNTER_OUTREACH',
            hourlyLimit: 18,
          },
        ],
      }),
    );
    const syncAdded = fleetSimCrudService.addSim(
      { phoneNumber: '+971501111112', label: 'Sync Hunter' },
      { authRoot, backupsRoot, configPath },
    );
    expect(syncAdded.ok).toBe(true);
    expect(syncAdded.data?.simIndex).toBe(12);
    expect(syncAdded.data?.id).toBe('sim-12');
  });
});
