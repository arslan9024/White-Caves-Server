import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { selectHealthyDispatchSim as selectSelectorSim } from './fleetDispatchSelector.fp.js';
import { canSimExecuteFeature } from './fleetRolePermissions.fp.js';
import { FleetPolicyError, fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { NINA_CAMPAIGN_FEATURES, SOVEREIGN_MASTER_DIGITS } from './fleetRoles.constants.js';
import type { FleetSimApprovalStatus, NinaCampaignFeature } from './fleetRoles.types.js';
import { selectHealthyDispatchSim as selectRoutingSim } from './fleetRouting.fp.js';

const DUBAI_DAYTIME_MS = Date.parse('2026-12-17T08:00:00.000Z'); // Thursday 12:00 GST

describe('Nina Outbound Campaign Gating (Black-Box M2 Acceptance)', () => {
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  beforeEach(() => {
    fleetRolePolicyService.resetForTests();
    const tmpDir = makeTempDir('wc-nina-gate-pool-');
    fleetRolePolicyService.setPoolConfigPathForTests(path.join(tmpDir, 'whatsapp-accounts.json'));
  });

  afterEach(() => {
    fleetRolePolicyService.resetForTests();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  async function seedSimWithStatus(params: {
    phoneDigits: string;
    roleTier: 'MASTER_HELPER' | 'SERVANT' | 'HUNTER';
    approvalStatus: Exclude<FleetSimApprovalStatus, 'UNDER_REVIEW'>;
    features?: Partial<Record<NinaCampaignFeature, boolean>>;
  }) {
    await fleetRolePolicyService.registerPairedSim({
      phoneDigits: params.phoneDigits,
      displayName: `Test SIM ${params.phoneDigits.slice(-4)}`,
    });
    const res = await fleetRolePolicyService.updateSimRole(
      params.phoneDigits,
      {
        roleTier: params.roleTier,
        approvalStatus: params.approvalStatus,
        features: params.features,
        explicitAdminToggle: true,
      },
      'admin-test',
    );
    expect(res.ok).toBe(true);
    return res.data!;
  }

  it('permits SOVEREIGN_MASTER (***0056 APPROVED) for all 8 Nina campaign features', async () => {
    await fleetRolePolicyService.ensureBootstrapped();
    const masterPolicy = await fleetRolePolicyService.getPolicyBySim(SOVEREIGN_MASTER_DIGITS);
    expect(masterPolicy?.maskedMsisdn).toBe('***0056');
    expect(masterPolicy?.roleTier).toBe('SOVEREIGN_MASTER');
    expect(masterPolicy?.approvalStatus).toBe('APPROVED');

    for (const feature of NINA_CAMPAIGN_FEATURES) {
      expect(canSimExecuteFeature(masterPolicy, feature).allowed).toBe(true);
      const gate = await fleetRolePolicyService.canDispatchWithFeature(SOVEREIGN_MASTER_DIGITS, feature);
      expect(gate.allowed).toBe(true);
      await expect(fleetRolePolicyService.assertCanDispatch(SOVEREIGN_MASTER_DIGITS, feature)).resolves.toMatchObject({
        phoneDigits: SOVEREIGN_MASTER_DIGITS,
      });
    }
  });

  it('permanently blocks HUNTER from OWNER_CONTACT_UNMASK (AEG-043-P) even when APPROVED', async () => {
    const hunterDigits = '971501110002';
    await seedSimWithStatus({
      phoneDigits: hunterDigits,
      roleTier: 'HUNTER',
      approvalStatus: 'APPROVED',
    });

    const attemptedGrant = await fleetRolePolicyService.updateSimRole(hunterDigits, {
      features: { OWNER_CONTACT_UNMASK: true },
    });
    expect(attemptedGrant.ok).toBe(false);
    expect(attemptedGrant.statusCode).toBe(400);

    const policy = await fleetRolePolicyService.getPolicyBySim(hunterDigits);
    expect(policy?.features.OWNER_CONTACT_UNMASK).toBe(false);
    expect(canSimExecuteFeature(policy, 'OWNER_CONTACT_UNMASK')).toEqual({
      allowed: false,
      reason: 'HUNTER_OWNER_UNMASK_FORBIDDEN',
    });

    await expect(fleetRolePolicyService.assertCanDispatch(hunterDigits, 'OWNER_CONTACT_UNMASK')).rejects.toThrowError(
      /HUNTER_OWNER_UNMASK_FORBIDDEN/,
    );
  });

  it('never allows non-master SIMs (MASTER_HELPER, SERVANT, HUNTER) to hold or execute FLEET_ADMIN_OVERRIDE', async () => {
    const tiers: Array<{ phoneDigits: string; tier: 'MASTER_HELPER' | 'SERVANT' | 'HUNTER' }> = [
      { phoneDigits: '971501110003', tier: 'MASTER_HELPER' },
      { phoneDigits: '971501110004', tier: 'SERVANT' },
      { phoneDigits: '971501110005', tier: 'HUNTER' },
    ];

    for (const t of tiers) {
      await seedSimWithStatus({
        phoneDigits: t.phoneDigits,
        roleTier: t.tier,
        approvalStatus: 'APPROVED',
      });

      const rejected = await fleetRolePolicyService.updateSimRole(t.phoneDigits, {
        features: { FLEET_ADMIN_OVERRIDE: true },
      });
      expect(rejected.ok).toBe(false);
      expect(rejected.statusCode).toBe(400);

      const policy = await fleetRolePolicyService.getPolicyBySim(t.phoneDigits);
      expect(policy?.features.FLEET_ADMIN_OVERRIDE).toBe(false);
      expect(canSimExecuteFeature(policy, 'FLEET_ADMIN_OVERRIDE')).toEqual({
        allowed: false,
        reason: 'FLEET_ADMIN_OVERRIDE_MASTER_ONLY',
      });
      await expect(fleetRolePolicyService.assertCanDispatch(t.phoneDigits, 'FLEET_ADMIN_OVERRIDE')).rejects.toThrowError(
        /FLEET_ADMIN_OVERRIDE_MASTER_ONLY/,
      );
    }
  });

  it('keeps SERVANT OWNER_CONTACT_UNMASK false by default, blocks implicit enable, allows explicit Admin toggle, and preserves it on partial updates', async () => {
    const servantDigits = '971501110006';
    await seedSimWithStatus({
      phoneDigits: servantDigits,
      roleTier: 'SERVANT',
      approvalStatus: 'APPROVED',
    });

    const initial = await fleetRolePolicyService.getPolicyBySim(servantDigits);
    expect(initial?.features.OWNER_CONTACT_UNMASK).toBe(false);
    expect((await fleetRolePolicyService.canDispatchWithFeature(servantDigits, 'OWNER_CONTACT_UNMASK')).allowed).toBe(false);

    const implicitRes = await fleetRolePolicyService.updateSimRole(
      servantDigits,
      { features: { OWNER_CONTACT_UNMASK: true }, explicitAdminToggle: false },
      'admin-1',
    );
    expect(implicitRes.ok).toBe(true);
    expect(implicitRes.data?.features.OWNER_CONTACT_UNMASK).toBe(false);

    const explicitRes = await fleetRolePolicyService.updateSimRole(
      servantDigits,
      { features: { OWNER_CONTACT_UNMASK: true }, explicitAdminToggle: true },
      'admin-1',
    );
    expect(explicitRes.ok).toBe(true);
    expect(explicitRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);

    const partialRes = await fleetRolePolicyService.updateSimRole(
      servantDigits,
      { features: { DOCUMENT_COLLECTION: true } },
      'admin-1',
    );
    expect(partialRes.ok).toBe(true);
    expect(partialRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);
    expect(partialRes.data?.features.DOCUMENT_COLLECTION).toBe(true);

    await expect(fleetRolePolicyService.assertCanDispatch(servantDigits, 'OWNER_CONTACT_UNMASK')).resolves.toMatchObject({
      phoneDigits: servantDigits,
    });
  });

  it('blocks PENDING, SUSPENDED, and UNDER_REVIEW SIMs across policy, dispatch selector, and routing', async () => {
    await fleetRolePolicyService.ensureBootstrapped();
    await fleetRolePolicyService.registerPairedSim({ phoneDigits: '971501110007', displayName: 'Pending Line' });
    await seedSimWithStatus({ phoneDigits: '971501110008', roleTier: 'HUNTER', approvalStatus: 'SUSPENDED' });
    await fleetRolePolicyService.registerPairedSim({ phoneDigits: '971563616136', displayName: 'Review Line', isUnderReview: true });

    const blockedItems = [
      { phoneDigits: '971501110007', expected: 'PENDING' },
      { phoneDigits: '971501110008', expected: 'SUSPENDED' },
      { phoneDigits: '971563616136', expected: 'UNDER_REVIEW' },
    ];

    for (const item of blockedItems) {
      const policy = await fleetRolePolicyService.getPolicyBySim(item.phoneDigits);
      expect(canSimExecuteFeature(policy, 'COLD_LEAD_OUTREACH')).toEqual({
        allowed: false,
        reason: `APPROVAL_STATUS_BLOCKED:${item.expected}`,
      });
      await expect(fleetRolePolicyService.assertCanDispatch(item.phoneDigits, 'COLD_LEAD_OUTREACH')).rejects.toThrowError(
        FleetPolicyError,
      );
    }

    const selectorRes = selectSelectorSim(
      [
        {
          phoneDigits: '971563616136',
          status: 'UNDER_REVIEW',
          pacingMode: 'UNDER_REVIEW',
          sentToday: 0,
          dailyLimit: 0,
          nextEligibleAtMs: 0,
        },
      ],
      DUBAI_DAYTIME_MS,
    );
    expect(selectorRes.ok).toBe(false);

    const routingRes = selectRoutingSim(
      [{ phoneDigits: '971563616136', status: 'UNDER_REVIEW', sentToday: 0, dailyLimit: 0 }],
      { preferredPhoneDigits: '971563616136', nowMs: DUBAI_DAYTIME_MS },
    );
    expect(routingRes.selectedPhoneDigits).toBeNull();
  });
});
