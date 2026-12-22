import express from 'express';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import whatsappFleetControlRouter from '../../../routes/whatsappFleetControl.routes.js';
import { FleetBootOrchestratorService } from '../FleetBootOrchestrator.service.js';
import { SOVEREIGN_MASTER_DIGITS } from './fleetRoles.constants.js';
import { executeCanonicalSessionMigration } from './fleetCanonicalMigration.service.js';
import {
  resolvePolicyBySimIdentifier,
  sanitizeRoleFeaturesForTier,
} from './fleetRolePermissions.fp.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { fleetSimCrudService } from './fleetSimCrud.service.js';
import { syncPoolAccountFromPolicy } from '../lindaPoolAccountsConfig.js';
import {
  isValidSessionId,
  normalizeSessionId,
  resolveCanonicalSimId,
} from '../sessionIdCodec.fp.js';

describe('Gate 2 Empirical Regression Probes (Spec Compliance)', () => {
  const tempDirs: string[] = [];

  function makeTmpDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  beforeEach(() => {
    fleetRolePolicyService.resetForTests();
  });

  afterEach(() => {
    fleetRolePolicyService.setPoolConfigPathForTests(undefined);
    fleetRolePolicyService.resetForTests();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('BUG-1 (sessionIdCodec.fp.ts): rejects leading-zero canonical IDs session-sim-00 and session-sim-01', () => {
    expect(isValidSessionId('session-sim-00')).toBe(false);
    expect(isValidSessionId('session-sim-01')).toBe(false);
    expect(() => normalizeSessionId('session-sim-01')).toThrow();
    expect(resolveCanonicalSimId('session-sim-01', ['session-sim-1'])).toBeNull();
  });

  it('BUG-2 (fleetRolePermissions.fp.ts): resolves bare 5-digit simIndex string "10000" consistently with 10000 and "sim-10000"', () => {
    const policies = new Map();
    policies.set(10000, {
      simIndex: 10000,
      simId: 'sim-10000',
      sessionId: 'session-sim-10000',
      msisdnHash: 'hash-10000',
      maskedMsisdn: '***9999',
    });

    expect(resolvePolicyBySimIdentifier(policies, 10000)?.simIndex).toBe(10000);
    expect(resolvePolicyBySimIdentifier(policies, 'sim-10000')?.simIndex).toBe(10000);
    expect(resolvePolicyBySimIdentifier(policies, '10000')?.simIndex).toBe(10000);
  });

  it('BUG-3 (fleetCanonicalMigration.fp.ts): remains idempotent on second run when legacyAccounts are still supplied', () => {
    const root = makeTmpDir('wc-mig-idem-');
    const authRoot = path.join(root, '.wwebjs_auth');
    fs.mkdirSync(path.join(authRoot, `session-${SOVEREIGN_MASTER_DIGITS}`), { recursive: true });
    fs.mkdirSync(path.join(authRoot, 'session-971589969886'), { recursive: true });

    const legacyAccounts = [
      { id: 'sim-01-master', phoneNumber: `+${SOVEREIGN_MASTER_DIGITS}`, role: 'master' as const },
      { id: 'sim-04-hunter', phoneNumber: '+971589969886', role: 'servant' as const },
    ];

    const run1 = executeCanonicalSessionMigration({ authRoot, legacyAccounts });
    const run2WithExisting = executeCanonicalSessionMigration({
      authRoot,
      legacyAccounts,
      existingPolicies: run1.plan.policies,
    });
    expect(run2WithExisting.plan.policies).toHaveLength(run1.plan.policies.length);
  });

  it('BUG-4a (whatsappFleetControl.routes.ts): blocks UNDER_REVIEW sim-11 on cooldown/reset & reconnect even before ensureBootstrapped()', async () => {
    const root = makeTmpDir('wc-ctrl-preboot-');
    fleetRolePolicyService.setPoolConfigPathForTests(path.join(root, 'whatsapp-accounts.json'));

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as express.Request & { user?: { id: string; email: string; role: string } }).user = {
        id: 'owner-1',
        email: 'owner@wc.ae',
        role: 'owner',
      };
      next();
    });
    app.use('/api/whatsapp/fleet', whatsappFleetControlRouter);

    const cooldownRes = await request(app).post('/api/whatsapp/fleet/sim-11/cooldown/reset');
    expect(cooldownRes.status).toBe(409);
    expect(cooldownRes.body.code).toBe('SIM_UNDER_REVIEW');

    const reconnectRes = await request(app)
      .post('/api/whatsapp/fleet/sim-11/reconnect')
      .send({ forceNewPairing: false });
    expect(reconnectRes.status).toBe(409);
    expect(reconnectRes.body.code).toBe('SIM_UNDER_REVIEW');
  });

  it('BUG-4b (fleetSimCrud.service.ts): rejects direct updateSim downgrade/reassignment of sim-0 even with confirmPrimaryMasterChange=true', async () => {
    const root = makeTmpDir('wc-crud-master-');
    const authRoot = path.join(root, '.wwebjs_auth');
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    const configPath = path.join(root, 'whatsapp-accounts.json');
    fs.mkdirSync(authRoot, { recursive: true });
    fs.mkdirSync(backupsRoot, { recursive: true });

    await fleetRolePolicyService.ensureBootstrapped();
    const sim0Policy = await fleetRolePolicyService.getPolicyBySim(0);
    syncPoolAccountFromPolicy(sim0Policy!, {
      phoneNumber: `+${SOVEREIGN_MASTER_DIGITS}`,
      configPath,
    });

    const res = await fleetSimCrudService.updateSim(
      'sim-0',
      { role: 'hunter', phoneNumber: '+971509998877', confirmPrimaryMasterChange: true },
      { authRoot, backupsRoot, configPath },
    );
    expect(res.ok).toBe(false);
    expect(res.statusCode).toBe(403);
    expect(res.code).toBe('SOVEREIGN_MASTER_LOCKED');
  });

  it('BUG-5 (FleetBootOrchestrator.service.ts): fails fast to NEEDS_PAIRING instead of throwing on corrupt tar.gz with matching sha256', async () => {
    const root = makeTmpDir('wc-boot-corrupt-tar-');
    const authRoot = path.join(root, '.wwebjs_auth');
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    fs.mkdirSync(authRoot, { recursive: true });
    fs.mkdirSync(backupsRoot, { recursive: true });

    const corruptBytes = Buffer.from('NOT_A_VALID_TAR_GZ');
    const corruptHash = createHash('sha256').update(corruptBytes).digest('hex');
    fs.writeFileSync(path.join(backupsRoot, 'sim-6.tar.gz'), corruptBytes);
    fs.writeFileSync(path.join(backupsRoot, 'sim-6.tar.gz.sha256'), `${corruptHash}  sim-6.tar.gz\n`);

    const orch = new FleetBootOrchestratorService({
      authDir: authRoot,
      backupDir: backupsRoot,
      staggerDelayMs: 0,
      sleep: async () => {},
      listActiveSims: async () => [{ simId: 'sim-6', phoneNumber: '+971506666666' }],
      connectSim: async () => 'READY',
    });

    await expect(orch.bootAllFleetSimsOnStartup()).resolves.toEqual({
      total: 1,
      ready: 0,
      needsPairing: 1,
    });
  });

  it('BUG-6 (whatsappFleetControl.routes.ts / fleetViewModel.fp.ts): GET /api/whatsapp/fleet/health includes phoneNumber for MD/admin without leaking phoneE164 (AEG-043-P)', async () => {
    const root = makeTmpDir('wc-health-mask-');
    fleetRolePolicyService.setPoolConfigPathForTests(path.join(root, 'whatsapp-accounts.json'));
    await fleetRolePolicyService.ensureBootstrapped();

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as express.Request & { user?: { id: string; email: string; role: string } }).user = {
        id: 'owner-1',
        email: 'owner@wc.ae',
        role: 'owner',
      };
      next();
    });
    app.use('/api/whatsapp/fleet', whatsappFleetControlRouter);

    const res = await request(app).get('/api/whatsapp/fleet/health');
    expect(res.status).toBe(200);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('phoneE164');
    expect(res.body.data.sims[0].phoneNumber).toBe(`+${SOVEREIGN_MASTER_DIGITS}`);
  });

  it('BUG-7b (fleetRolePermissions.fp.ts): sanitizeRoleFeaturesForTier never grants FLEET_ADMIN_OVERRIDE when simIndex !== 0', () => {
    const features = sanitizeRoleFeaturesForTier({
      simIndex: 2,
      roleTier: 'SOVEREIGN_MASTER',
      approvalStatus: 'APPROVED',
    });
    expect(features.FLEET_ADMIN_OVERRIDE).toBe(false);
  });
});
