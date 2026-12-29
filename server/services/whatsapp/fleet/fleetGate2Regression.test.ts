import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SOVEREIGN_MASTER_DIGITS } from './fleetRoles.constants.js';
import { executeCanonicalSessionMigration } from './fleetCanonicalMigration.service.js';
import { verifyAndRestoreCanonicalSimSnapshot } from './fleetCanonicalSnapshot.service.js';
import { resolvePolicyByPhone, sanitizeRoleFeaturesForTier } from './fleetRolePermissions.fp.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import type { FleetSimPolicyRecord } from './fleetRoles.types.js';
import { fleetSimCrudService } from './fleetSimCrud.service.js';
import { buildFleetHealthSnapshot } from './fleetTelemetryPayload.fp.js';
import {
  isValidSessionId,
  normalizeSessionId,
  resolveCanonicalPhoneDigits,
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

  it('BUG-1 (sessionIdCodec.fp.ts): rejects double-prefixed and non-canonical session IDs', () => {
    expect(isValidSessionId('session-session-971505760056')).toBe(false);
    expect(isValidSessionId('session-00112233')).toBe(false);
    expect(() => normalizeSessionId('session-session-971505760056')).toThrow();
    expect(resolveCanonicalPhoneDigits('session-session-971505760056', ['971505760056'])).toBeNull();
  });

  it('BUG-2 (fleetRolePermissions.fp.ts): resolves phoneDigits, +E164, session-<digits>, and ***XXXX consistently', () => {
    const policies = new Map<string, FleetSimPolicyRecord>();
    policies.set('971501239999', {
      phoneDigits: '971501239999',
      sessionId: 'session-971501239999',
      msisdnHash: 'hash-971501239999',
      maskedMsisdn: '***9999',
      displayName: 'Test Line',
      roleTier: 'HUNTER',
      approvalStatus: 'APPROVED',
      features: sanitizeRoleFeaturesForTier({
        phoneDigits: '971501239999',
        roleTier: 'HUNTER',
        approvalStatus: 'APPROVED',
      }),
      isLocked: false,
      lockedReason: null,
      snapshotSha256: null,
      snapshotUpdatedAt: null,
      approvedByUserId: null,
      approvedAt: null,
      updatedAt: new Date().toISOString(),
    });

    expect(resolvePolicyByPhone(policies, '971501239999')?.phoneDigits).toBe('971501239999');
    expect(resolvePolicyByPhone(policies, '+971501239999')?.phoneDigits).toBe('971501239999');
    expect(resolvePolicyByPhone(policies, 'session-971501239999')?.phoneDigits).toBe('971501239999');
    expect(resolvePolicyByPhone(policies, '***9999')?.phoneDigits).toBe('971501239999');
  });

  it('BUG-3 (fleetCanonicalMigration.service.ts): remains idempotent on second run when legacyAccounts are supplied', () => {
    const root = makeTmpDir('wc-mig-idem-');
    const authRoot = path.join(root, '.wwebjs_auth');
    fs.mkdirSync(path.join(authRoot, `session-${SOVEREIGN_MASTER_DIGITS}`), { recursive: true });
    fs.mkdirSync(path.join(authRoot, 'session-971589969886'), { recursive: true });

    const legacyAccounts = [
      { id: SOVEREIGN_MASTER_DIGITS, phoneNumber: `+${SOVEREIGN_MASTER_DIGITS}`, role: 'master' as const },
      { id: '971589969886', phoneNumber: '+971589969886', role: 'servant' as const },
    ];

    const run1 = executeCanonicalSessionMigration({ authRoot, legacyAccounts });
    const run2WithExisting = executeCanonicalSessionMigration({
      authRoot,
      legacyAccounts,
      existingPolicies: run1.plan.policies,
    });
    expect(run2WithExisting.plan.policies).toHaveLength(run1.plan.policies.length);
  });

  it('BUG-4a (fleetRolePolicy.service.ts): blocks UNDER_REVIEW SIMs on mutation and dispatch', async () => {
    const root = makeTmpDir('wc-policy-review-');
    fleetRolePolicyService.setPoolConfigPathForTests(path.join(root, 'whatsapp-accounts.json'));
    await fleetRolePolicyService.registerPairedSim({
      phoneDigits: '971563616136',
      isUnderReview: true,
    });

    const updateRes = await fleetRolePolicyService.updateSimRole('971563616136', { approvalStatus: 'APPROVED' });
    expect(updateRes.ok).toBe(false);
    expect(updateRes.statusCode).toBe(409);
    expect(updateRes.code).toBe('SIM_UNDER_REVIEW');

    const gate = fleetRolePolicyService.evaluateCampaignDispatchGateSync('971563616136', 'COLD_LEAD_OUTREACH');
    expect(gate.allowed).toBe(false);
    expect(gate.reason).toBe('APPROVAL_STATUS_BLOCKED:UNDER_REVIEW');
  });

  it('BUG-4b (fleetSimCrud.service.ts): rejects direct updateSim downgrade/reassignment of SOVEREIGN_MASTER even with confirmPrimaryMasterChange=true', async () => {
    const root = makeTmpDir('wc-crud-master-');
    const authRoot = path.join(root, '.wwebjs_auth');
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    const configPath = path.join(root, 'whatsapp-accounts.json');
    fs.mkdirSync(authRoot, { recursive: true });
    fs.mkdirSync(backupsRoot, { recursive: true });

    await fleetRolePolicyService.ensureBootstrapped();

    const res = await fleetSimCrudService.updateSim(
      SOVEREIGN_MASTER_DIGITS,
      { role: 'hunter', phoneNumber: '+971509998877', confirmPrimaryMasterChange: true },
      { authRoot, backupsRoot, configPath },
    );
    expect(res.ok).toBe(false);
    expect(res.statusCode).toBe(403);
    expect(res.code).toBe('SOVEREIGN_MASTER_LOCKED');
  });

  it('BUG-5 (fleetCanonicalSnapshot.service.ts): quarantines corrupt tar.gz with matching sha256 instead of throwing', () => {
    const root = makeTmpDir('wc-boot-corrupt-tar-');
    const authRoot = path.join(root, '.wwebjs_auth');
    const backupsRoot = path.join(root, '.wwebjs_auth_backups');
    fs.mkdirSync(authRoot, { recursive: true });
    fs.mkdirSync(backupsRoot, { recursive: true });

    const digits = '971506666666';
    const corruptBytes = Buffer.from('NOT_A_VALID_TAR_GZ');
    const corruptHash = createHash('sha256').update(corruptBytes).digest('hex');
    fs.writeFileSync(path.join(backupsRoot, `${digits}.tar.gz`), corruptBytes);
    fs.writeFileSync(path.join(backupsRoot, `${digits}.tar.gz.sha256`), `${corruptHash}  ${digits}.tar.gz\n`);

    const restore = verifyAndRestoreCanonicalSimSnapshot({ phoneDigits: digits, authRoot, backupsRoot });
    expect(restore.status).toBe('QUARANTINED');
    expect(restore.restored).toBe(false);
  });

  it('BUG-6 (fleetViewModel.fp.ts / fleetTelemetryPayload.fp.ts): emits phoneDigits + maskedPhone without leaking phoneE164 (AEG-043-P)', () => {
    const snapshot = buildFleetHealthSnapshot(
      [
        {
          phoneDigits: SOVEREIGN_MASTER_DIGITS,
          maskedPhone: `+${SOVEREIGN_MASTER_DIGITS}`,
          status: 'READY',
          cooldownUntil: null,
          dailyOutboundCount: 0,
          consecutiveErrors: 0,
          healthScore: 100,
          vault: { lastSnapshotAt: null, generationCount: 1, checksumValid: true },
        },
      ],
      1,
    );
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('phoneE164');
    expect(snapshot.sims[0]?.phoneDigits).toBe(SOVEREIGN_MASTER_DIGITS);
    expect(snapshot.sims[0]?.maskedPhone).toBe('***0056');
    expect(snapshot.masterAccount?.phoneDigits).toBe(SOVEREIGN_MASTER_DIGITS);
    expect(snapshot.masterKey).toBe(SOVEREIGN_MASTER_DIGITS);
  });

  it('BUG-7b (fleetRolePermissions.fp.ts): sanitizeRoleFeaturesForTier never grants FLEET_ADMIN_OVERRIDE to non-master lines', () => {
    const features = sanitizeRoleFeaturesForTier({
      phoneDigits: '971501112233',
      roleTier: 'SOVEREIGN_MASTER',
      approvalStatus: 'APPROVED',
    });
    expect(features.FLEET_ADMIN_OVERRIDE).toBe(false);
  });
});
