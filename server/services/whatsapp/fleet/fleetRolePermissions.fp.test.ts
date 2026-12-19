import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canSimExecuteFeature,
  computeDisabledFeaturesForPolicy,
  resolveNinaFeatureForCampaign,
  sanitizeRoleFeaturesForTier,
  toFleetSimRoleDTO,
  validateRoleMutationPolicy,
} from './fleetRolePermissions.fp.js';
import { FleetPolicyError, FleetRolePolicyService } from './fleetRolePolicy.service.js';
import { NINA_CAMPAIGN_FEATURES, SOVEREIGN_MASTER_DIGITS, UNDER_REVIEW_RESERVED_DIGITS } from './fleetRoles.constants.js';
import type { FleetSimPolicyRecord } from './fleetRoles.types.js';

function makePolicy(overrides: Partial<FleetSimPolicyRecord> = {}): FleetSimPolicyRecord {
  const now = new Date().toISOString();
  return {
    simIndex: 2,
    simId: 'sim-2',
    sessionId: 'session-sim-2',
    msisdnHash: 'hash-sim-2',
    maskedMsisdn: '***2233',
    displayName: 'Test SIM 2',
    roleTier: 'HUNTER',
    approvalStatus: 'APPROVED',
    features: {
      COLD_INVENTORY_SCOUT: true,
      COLD_LEAD_OUTREACH: true,
      WARM_NURTURE_FOLLOWUP: false,
      VIEWING_SCHEDULER: false,
      DOCUMENT_COLLECTION: false,
      DEAL_CLOSING_NEGOTIATION: false,
      OWNER_CONTACT_UNMASK: false,
      FLEET_ADMIN_OVERRIDE: false,
    },
    isLocked: false,
    lockedReason: null,
    snapshotSha256: null,
    snapshotUpdatedAt: null,
    approvedByUserId: null,
    approvedAt: null,
    updatedAt: now,
    ...overrides,
  };
}

describe('M2: Nina Permission Engine (fleetRolePermissions.fp & FleetRolePolicyService)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTempPoolPath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-policy-pool-'));
    tempDirs.push(dir);
    return path.join(dir, 'whatsapp-accounts.json');
  }

  describe('Pure FP Permission Matrix & Sanitization', () => {
    it('locks sim-0 to all 8 features true and UNDER_REVIEW to all 8 features false', () => {
      const masterFeatures = sanitizeRoleFeaturesForTier({
        simIndex: 0,
        roleTier: 'SOVEREIGN_MASTER',
        approvalStatus: 'APPROVED',
        requestedFeatures: { COLD_LEAD_OUTREACH: false, FLEET_ADMIN_OVERRIDE: false },
      });
      for (const f of NINA_CAMPAIGN_FEATURES) {
        expect(masterFeatures[f]).toBe(true);
      }

      const reviewFeatures = sanitizeRoleFeaturesForTier({
        simIndex: 11,
        roleTier: 'MASTER_HELPER',
        approvalStatus: 'UNDER_REVIEW',
        requestedFeatures: { WARM_NURTURE_FOLLOWUP: true, OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: true,
      });
      for (const f of NINA_CAMPAIGN_FEATURES) {
        expect(reviewFeatures[f]).toBe(false);
      }
    });

    it('blocks FLEET_ADMIN_OVERRIDE on non-sim-0 (including SOVEREIGN_MASTER tier) and OWNER_CONTACT_UNMASK on HUNTER', () => {
      const hunter = sanitizeRoleFeaturesForTier({
        simIndex: 3,
        roleTier: 'HUNTER',
        approvalStatus: 'APPROVED',
        requestedFeatures: { FLEET_ADMIN_OVERRIDE: true, OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: true,
      });
      expect(hunter.FLEET_ADMIN_OVERRIDE).toBe(false);
      expect(hunter.OWNER_CONTACT_UNMASK).toBe(false);

      const nonZeroMaster = sanitizeRoleFeaturesForTier({
        simIndex: 2,
        roleTier: 'SOVEREIGN_MASTER',
        approvalStatus: 'APPROVED',
      });
      expect(nonZeroMaster.FLEET_ADMIN_OVERRIDE).toBe(false);
    });

    it('preserves SERVANT OWNER_CONTACT_UNMASK on unrelated partial updates and requires explicitAdminToggle to enable', () => {
      const withoutExplicitToggle = sanitizeRoleFeaturesForTier({
        simIndex: 4,
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        requestedFeatures: { OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: false,
      });
      expect(withoutExplicitToggle.OWNER_CONTACT_UNMASK).toBe(false);

      const granted = sanitizeRoleFeaturesForTier({
        simIndex: 4,
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        requestedFeatures: { OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: true,
      });
      expect(granted.OWNER_CONTACT_UNMASK).toBe(true);

      const partialPatch = sanitizeRoleFeaturesForTier({
        simIndex: 4,
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        requestedFeatures: { DOCUMENT_COLLECTION: true },
        existingPolicy: { roleTier: 'SERVANT', features: granted },
      });
      expect(partialPatch.DOCUMENT_COLLECTION).toBe(true);
      expect(partialPatch.OWNER_CONTACT_UNMASK).toBe(true);

      const switchedIntoServant = sanitizeRoleFeaturesForTier({
        simIndex: 4,
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        existingPolicy: { roleTier: 'MASTER_HELPER', features: { ...granted, OWNER_CONTACT_UNMASK: true } },
      });
      expect(switchedIntoServant.OWNER_CONTACT_UNMASK).toBe(false);
    });

    it('validates sim-0 locks, UNDER_REVIEW locks, reserved tiers, and forbidden flags', () => {
      const sim0 = makePolicy({ simIndex: 0, simId: 'sim-0', roleTier: 'SOVEREIGN_MASTER', isLocked: true });
      expect(validateRoleMutationPolicy(sim0, { roleTier: 'SERVANT' })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });
      expect(validateRoleMutationPolicy(sim0, { approvalStatus: 'SUSPENDED' })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });
      expect(validateRoleMutationPolicy(sim0, { features: { COLD_LEAD_OUTREACH: false } })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });
      expect(validateRoleMutationPolicy(sim0, { deleteRequested: true })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });

      const underReview = makePolicy({ simIndex: 11, approvalStatus: 'UNDER_REVIEW', isLocked: true });
      expect(validateRoleMutationPolicy(underReview, { approvalStatus: 'APPROVED' })).toMatchObject({ ok: false, statusCode: 409, code: 'SIM_UNDER_REVIEW' });

      const hunter = makePolicy({ simIndex: 2, roleTier: 'HUNTER' });
      expect(validateRoleMutationPolicy(hunter, { roleTier: 'SOVEREIGN_MASTER' })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_RESERVED_FOR_SIM_0' });
      expect(validateRoleMutationPolicy(hunter, { features: { FLEET_ADMIN_OVERRIDE: true } })).toMatchObject({ ok: false, statusCode: 400, code: 'FLEET_ADMIN_OVERRIDE_FORBIDDEN' });
      expect(validateRoleMutationPolicy(hunter, { features: { OWNER_CONTACT_UNMASK: true } })).toMatchObject({ ok: false, statusCode: 400, code: 'HUNTER_OWNER_UNMASK_FORBIDDEN' });
    });

    it('enforces canSimExecuteFeature across PENDING, SUSPENDED, UNDER_REVIEW, HUNTER, and SERVANT', () => {
      expect(canSimExecuteFeature(null, 'COLD_LEAD_OUTREACH')).toEqual({ allowed: false, reason: 'POLICY_NOT_FOUND' });
      expect(canSimExecuteFeature(makePolicy({ approvalStatus: 'PENDING' }), 'COLD_LEAD_OUTREACH')).toEqual({ allowed: false, reason: 'APPROVAL_STATUS_BLOCKED:PENDING' });
      expect(canSimExecuteFeature(makePolicy({ approvalStatus: 'SUSPENDED' }), 'COLD_LEAD_OUTREACH')).toEqual({ allowed: false, reason: 'APPROVAL_STATUS_BLOCKED:SUSPENDED' });
      expect(canSimExecuteFeature(makePolicy({ approvalStatus: 'UNDER_REVIEW' }), 'COLD_LEAD_OUTREACH')).toEqual({ allowed: false, reason: 'APPROVAL_STATUS_BLOCKED:UNDER_REVIEW' });

      const approvedHunter = makePolicy({ roleTier: 'HUNTER', approvalStatus: 'APPROVED' });
      expect(canSimExecuteFeature(approvedHunter, 'COLD_LEAD_OUTREACH').allowed).toBe(true);
      expect(canSimExecuteFeature(approvedHunter, 'WARM_NURTURE_FOLLOWUP').allowed).toBe(false);
      expect(canSimExecuteFeature(approvedHunter, 'OWNER_CONTACT_UNMASK')).toEqual({ allowed: false, reason: 'HUNTER_OWNER_UNMASK_FORBIDDEN' });
      expect(canSimExecuteFeature(approvedHunter, 'FLEET_ADMIN_OVERRIDE')).toEqual({ allowed: false, reason: 'FLEET_ADMIN_OVERRIDE_MASTER_ONLY' });
    });

    it('projects AEG-043-P DTOs and resolves campaign features', () => {
      expect(resolveNinaFeatureForCampaign({ sequenceKey: 'TENANT_FOLLOWUP' })).toBe('VIEWING_SCHEDULER');
      expect(resolveNinaFeatureForCampaign({ sequenceKey: 'LANDLORD_RETENTION_RENEWAL' })).toBe('WARM_NURTURE_FOLLOWUP');
      expect(resolveNinaFeatureForCampaign({ campaignId: 'dh2-part-1', isColdOutreach: true })).toBe('COLD_LEAD_OUTREACH');

      const dto = toFleetSimRoleDTO(makePolicy({ maskedMsisdn: '+971505760056', roleTier: 'HUNTER' }));
      expect(dto.maskedMsisdn).toBe('***0056');
      expect(dto.disabledFeatures).toEqual(['FLEET_ADMIN_OVERRIDE', 'OWNER_CONTACT_UNMASK']);
      expect(computeDisabledFeaturesForPolicy(0, 'SOVEREIGN_MASTER', 'APPROVED')).toHaveLength(8);
    });
  });

  describe('FleetRolePolicyService', () => {
    it('bootstraps sim-0, ***6136 UNDER_REVIEW, and 4 system presets', async () => {
      const svc = new FleetRolePolicyService();
      svc.setPoolConfigPathForTests(makeTempPoolPath());
      await svc.ensureBootstrapped();

      const roles = await svc.listSimRoles();
      const sim0 = roles.find((r) => r.simIndex === 0);
      const review = roles.find((r) => r.maskedMsisdn === '***6136');
      expect(sim0?.roleTier).toBe('SOVEREIGN_MASTER');
      expect(sim0?.approvalStatus).toBe('APPROVED');
      expect(sim0?.isLocked).toBe(true);
      expect(review?.approvalStatus).toBe('UNDER_REVIEW');
      expect(review?.isLocked).toBe(true);
      expect(await svc.isSimUnderReview(UNDER_REVIEW_RESERVED_DIGITS[0])).toBe(true);
      expect(await svc.isSimUnderReview(SOVEREIGN_MASTER_DIGITS)).toBe(false);

      const presets = await svc.listPresets();
      expect(presets).toHaveLength(4);
      expect(presets.every((p) => p.isSystem)).toBe(true);
    });

    it('registers newly paired non-sim-0 as HUNTER/PENDING, blocks outbound until APPROVED, and applies presets', async () => {
      const svc = new FleetRolePolicyService();
      const poolPath = makeTempPoolPath();
      svc.setPoolConfigPathForTests(poolPath);

      const paired = await svc.registerPairedSim({ simIndex: 2, rawPhone: '+971501234567', displayName: 'New Line 2' });
      expect(paired.roleTier).toBe('HUNTER');
      expect(paired.approvalStatus).toBe('PENDING');
      expect(paired.maskedMsisdn).toBe('***4567');

      // Bare MSISDN digits (without leading '+') must resolve cleanly to sim-0 and sim-2
      expect((await svc.getPolicyBySim('971505760056'))?.simId).toBe('sim-0');
      expect((await svc.getPolicyBySim('971501234567'))?.simId).toBe('sim-2');
      await expect(svc.assertCanDispatch('971505760056', 'COLD_LEAD_OUTREACH')).resolves.toMatchObject({ simId: 'sim-0' });
      await expect(svc.assertCanDispatch('971501234567', 'COLD_LEAD_OUTREACH')).rejects.toThrowError(/APPROVAL_STATUS_BLOCKED:PENDING/);

      await expect(svc.assertCanDispatch('sim-2', 'COLD_LEAD_OUTREACH')).rejects.toThrowError(FleetPolicyError);
      await expect(svc.assertCanDispatch('sim-99', 'COLD_LEAD_OUTREACH')).rejects.toThrowError(/POLICY_BLOCKED:POLICY_NOT_FOUND/);
      expect(svc.evaluateCampaignDispatchGateSync('sim-99', 'COLD_LEAD_OUTREACH')).toMatchObject({ allowed: false, reason: 'POLICY_NOT_FOUND' });

      const prevVitest = process.env.VITEST;
      const prevEnv = process.env.NODE_ENV;
      try {
        delete process.env.VITEST;
        process.env.NODE_ENV = 'production';
        const prodSvc = new FleetRolePolicyService();
        expect(prodSvc.evaluateCampaignDispatchGateSync('sim-99', 'COLD_LEAD_OUTREACH')).toMatchObject({ allowed: false, reason: 'POLICY_NOT_FOUND' });
      } finally {
        if (prevVitest === undefined) delete process.env.VITEST;
        else process.env.VITEST = prevVitest;
        if (prevEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = prevEnv;
      }

      // Promote via Staff Servant + Owner Unmask preset & approve
      const servantPresetRes = await svc.updateSimRole('sim-2', {
        presetId: 'staff-servant-owner-unmask',
        approvalStatus: 'APPROVED',
      }, 'admin-1');
      expect(servantPresetRes.ok).toBe(true);
      expect(servantPresetRes.data?.roleTier).toBe('SERVANT');
      expect(servantPresetRes.data?.approvalStatus).toBe('APPROVED');
      expect(servantPresetRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);

      // Partial patch preserves SERVANT OWNER_CONTACT_UNMASK
      const partialRes = await svc.updateSimRole('sim-2', { features: { DOCUMENT_COLLECTION: true } }, 'admin-1');
      expect(partialRes.ok).toBe(true);
      expect(partialRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);
      expect(partialRes.data?.features.DOCUMENT_COLLECTION).toBe(true);

      // Digest update & removal work on unlocked SIM, rejected on sim-0 and UNDER_REVIEW
      const digestUpdated = await svc.updateSnapshotDigest('sim-2', 'abc123');
      expect(digestUpdated?.snapshotSha256).toBe('abc123');
      expect((await svc.removeUnlockedSimPolicy('sim-0')).statusCode).toBe(403);
      expect((await svc.removeUnlockedSimPolicy('***6136')).statusCode).toBe(409);
      expect((await svc.removeUnlockedSimPolicy('sim-2')).statusCode).toBe(200);
    });

    it('creates and deletes custom presets while protecting system presets and enforcing AEG-043-P', async () => {
      const svc = new FleetRolePolicyService();
      svc.setPoolConfigPathForTests(makeTempPoolPath());

      const badHunter = await svc.createPreset({
        name: 'Bad Hunter',
        roleTier: 'HUNTER',
        features: { OWNER_CONTACT_UNMASK: true },
      });
      expect(badHunter.statusCode).toBe(400);

      const created = await svc.createPreset({
        name: 'Custom Closer Helper',
        roleTier: 'MASTER_HELPER',
        features: { COLD_LEAD_OUTREACH: false, DEAL_CLOSING_NEGOTIATION: true },
      });
      expect(created.statusCode).toBe(201);
      expect(created.data?.isSystem).toBe(false);

      const dup = await svc.createPreset({ name: 'Custom Closer Helper', roleTier: 'MASTER_HELPER' });
      expect(dup.statusCode).toBe(409);

      const sysDel = await svc.deletePreset('preset-external-hunter-scoped');
      expect(sysDel.statusCode).toBe(403);

      const customDel = await svc.deletePreset(created.data!.id);
      expect(customDel.statusCode).toBe(200);
    });
  });
});
