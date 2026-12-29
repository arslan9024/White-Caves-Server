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
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

function makePolicy(overrides: Partial<FleetSimPolicyRecord> = {}): FleetSimPolicyRecord {
  const now = new Date().toISOString();
  const phoneDigits = overrides.phoneDigits ?? '971501232233';
  return {
    phoneDigits,
    sessionId: `session-${phoneDigits}`,
    msisdnHash: `hash-${phoneDigits}`,
    maskedMsisdn: '***2233',
    displayName: 'Test SIM 971501232233',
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
    it('locks SOVEREIGN_MASTER to all 8 features true and UNDER_REVIEW to all 8 features false', () => {
      const masterFeatures = sanitizeRoleFeaturesForTier({
        phoneDigits: SOVEREIGN_MASTER_DIGITS,
        roleTier: 'SOVEREIGN_MASTER',
        approvalStatus: 'APPROVED',
        requestedFeatures: { COLD_LEAD_OUTREACH: false, FLEET_ADMIN_OVERRIDE: false },
      });
      for (const f of NINA_CAMPAIGN_FEATURES) {
        expect(masterFeatures[f]).toBe(true);
      }

      const reviewFeatures = sanitizeRoleFeaturesForTier({
        phoneDigits: '971563616136',
        roleTier: 'MASTER_HELPER',
        approvalStatus: 'UNDER_REVIEW',
        requestedFeatures: { WARM_NURTURE_FOLLOWUP: true, OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: true,
      });
      for (const f of NINA_CAMPAIGN_FEATURES) {
        expect(reviewFeatures[f]).toBe(false);
      }
    });

    it('blocks FLEET_ADMIN_OVERRIDE on non-master phoneDigits and OWNER_CONTACT_UNMASK on HUNTER', () => {
      const hunter = sanitizeRoleFeaturesForTier({
        phoneDigits: '971501110003',
        roleTier: 'HUNTER',
        approvalStatus: 'APPROVED',
        requestedFeatures: { FLEET_ADMIN_OVERRIDE: true, OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: true,
      });
      expect(hunter.FLEET_ADMIN_OVERRIDE).toBe(false);
      expect(hunter.OWNER_CONTACT_UNMASK).toBe(false);

      const nonMasterTier = sanitizeRoleFeaturesForTier({
        phoneDigits: '971501110002',
        roleTier: 'SOVEREIGN_MASTER',
        approvalStatus: 'APPROVED',
      });
      expect(nonMasterTier.FLEET_ADMIN_OVERRIDE).toBe(false);
    });

    it('preserves SERVANT OWNER_CONTACT_UNMASK on unrelated partial updates and requires explicitAdminToggle to enable', () => {
      const withoutExplicitToggle = sanitizeRoleFeaturesForTier({
        phoneDigits: '971501110004',
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        requestedFeatures: { OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: false,
      });
      expect(withoutExplicitToggle.OWNER_CONTACT_UNMASK).toBe(false);

      const granted = sanitizeRoleFeaturesForTier({
        phoneDigits: '971501110004',
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        requestedFeatures: { OWNER_CONTACT_UNMASK: true },
        explicitAdminToggle: true,
      });
      expect(granted.OWNER_CONTACT_UNMASK).toBe(true);

      const partialPatch = sanitizeRoleFeaturesForTier({
        phoneDigits: '971501110004',
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        requestedFeatures: { DOCUMENT_COLLECTION: true },
        existingPolicy: { roleTier: 'SERVANT', features: granted },
      });
      expect(partialPatch.DOCUMENT_COLLECTION).toBe(true);
      expect(partialPatch.OWNER_CONTACT_UNMASK).toBe(true);

      const switchedIntoServant = sanitizeRoleFeaturesForTier({
        phoneDigits: '971501110004',
        roleTier: 'SERVANT',
        approvalStatus: 'APPROVED',
        existingPolicy: { roleTier: 'MASTER_HELPER', features: { ...granted, OWNER_CONTACT_UNMASK: true } },
      });
      expect(switchedIntoServant.OWNER_CONTACT_UNMASK).toBe(false);
    });

    it('validates SOVEREIGN_MASTER locks, UNDER_REVIEW locks, reserved tiers, and forbidden flags', () => {
      const master = makePolicy({
        phoneDigits: SOVEREIGN_MASTER_DIGITS,
        sessionId: `session-${SOVEREIGN_MASTER_DIGITS}`,
        roleTier: 'SOVEREIGN_MASTER',
        isLocked: true,
      });
      expect(validateRoleMutationPolicy(master, { roleTier: 'SERVANT' })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });
      expect(validateRoleMutationPolicy(master, { approvalStatus: 'SUSPENDED' })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });
      expect(validateRoleMutationPolicy(master, { features: { COLD_LEAD_OUTREACH: false } })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });
      expect(validateRoleMutationPolicy(master, { deleteRequested: true })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED' });

      const underReview = makePolicy({ phoneDigits: '971563616136', approvalStatus: 'UNDER_REVIEW', isLocked: true });
      expect(validateRoleMutationPolicy(underReview, { approvalStatus: 'APPROVED' })).toMatchObject({ ok: false, statusCode: 409, code: 'SIM_UNDER_REVIEW' });

      const hunter = makePolicy({ phoneDigits: '971501110002', roleTier: 'HUNTER' });
      expect(validateRoleMutationPolicy(hunter, { roleTier: 'SOVEREIGN_MASTER' })).toMatchObject({ ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_RESERVED' });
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

      const dto = toFleetSimRoleDTO(makePolicy({ phoneDigits: '971501232233', maskedMsisdn: '+971501232233', roleTier: 'HUNTER' }));
      expect(dto.phoneDigits).toBe('971501232233');
      expect(dto.maskedMsisdn).toBe('***2233');
      expect(dto.disabledFeatures).toEqual(['FLEET_ADMIN_OVERRIDE', 'OWNER_CONTACT_UNMASK']);
      expect(computeDisabledFeaturesForPolicy(SOVEREIGN_MASTER_DIGITS, 'SOVEREIGN_MASTER', 'APPROVED')).toHaveLength(8);
    });
  });

  describe('FleetRolePolicyService', () => {
    it('bootstraps SOVEREIGN_MASTER and 4 system presets cleanly keyed by phoneDigits', async () => {
      const svc = new FleetRolePolicyService();
      svc.setPoolConfigPathForTests(makeTempPoolPath());
      await svc.ensureBootstrapped();

      const roles = await svc.listSimRoles();
      const master = roles.find((r) => r.phoneDigits === SOVEREIGN_MASTER_DIGITS);
      const review = roles.find((r) => r.maskedMsisdn === '***6136');
      expect(master?.roleTier).toBe('SOVEREIGN_MASTER');
      expect(master?.approvalStatus).toBe('APPROVED');
      expect(master?.isLocked).toBe(true);
      expect(review).toBeUndefined();
      expect(UNDER_REVIEW_RESERVED_DIGITS).toHaveLength(0);
      expect(await svc.isSimUnderReview(SOVEREIGN_MASTER_DIGITS)).toBe(false);

      const presets = await svc.listPresets();
      expect(presets).toHaveLength(4);
      expect(presets.every((p) => p.isSystem)).toBe(true);
    });

    it('registers newly paired non-master as HUNTER/PENDING, orders Master first, and applies presets', async () => {
      const svc = new FleetRolePolicyService();
      svc.resetForTests();

      const paired = await svc.registerPairedSim({ rawPhone: '+971501234567', displayName: 'New Line' });
      expect(paired.phoneDigits).toBe('971501234567');
      expect(paired.sessionId).toBe('session-971501234567');
      expect(paired.roleTier).toBe('HUNTER');
      expect(paired.approvalStatus).toBe('PENDING');
      expect(paired.maskedMsisdn).toBe('***4567');

      await svc.registerPairedSim({ rawPhone: '+971500001111', displayName: 'Earlier Digits Line' });
      const listed = await svc.listSimRoles();
      expect(listed[0]?.phoneDigits).toBe(SOVEREIGN_MASTER_DIGITS);
      expect(listed[1]?.phoneDigits).toBe('971500001111');
      expect(listed[2]?.phoneDigits).toBe('971501234567');

      expect((await svc.getPolicyBySim(FLEET_MASTER_PHONE_DIGITS))?.phoneDigits).toBe(FLEET_MASTER_PHONE_DIGITS);
      expect((await svc.getPolicyBySim('971501234567'))?.phoneDigits).toBe('971501234567');
      await expect(svc.assertCanDispatch(FLEET_MASTER_PHONE_DIGITS, 'COLD_LEAD_OUTREACH')).resolves.toMatchObject({
        phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      });
      await expect(svc.assertCanDispatch('971501234567', 'COLD_LEAD_OUTREACH')).rejects.toThrowError(/APPROVAL_STATUS_BLOCKED:PENDING/);

      await expect(svc.assertCanDispatch('971501234567', 'COLD_LEAD_OUTREACH')).rejects.toThrowError(FleetPolicyError);
      await expect(svc.assertCanDispatch('971509999999', 'COLD_LEAD_OUTREACH')).rejects.toThrowError(/POLICY_BLOCKED:POLICY_NOT_FOUND/);
      expect(svc.evaluateCampaignDispatchGateSync('971509999999', 'COLD_LEAD_OUTREACH')).toMatchObject({
        allowed: false,
        reason: 'POLICY_NOT_FOUND',
      });

      const prevVitest = process.env.VITEST;
      const prevEnv = process.env.NODE_ENV;
      try {
        delete process.env.VITEST;
        process.env.NODE_ENV = 'production';
        const prodSvc = new FleetRolePolicyService();
        expect(prodSvc.evaluateCampaignDispatchGateSync('971509999999', 'COLD_LEAD_OUTREACH')).toMatchObject({
          allowed: false,
          reason: 'POLICY_NOT_FOUND',
        });
      } finally {
        if (prevVitest === undefined) delete process.env.VITEST;
        else process.env.VITEST = prevVitest;
        if (prevEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = prevEnv;
      }

      const servantPresetRes = await svc.updateSimRole('971501234567', {
        presetId: 'staff-servant-owner-unmask',
        approvalStatus: 'APPROVED',
      }, 'admin-1');
      expect(servantPresetRes.ok).toBe(true);
      expect(servantPresetRes.data?.roleTier).toBe('SERVANT');
      expect(servantPresetRes.data?.approvalStatus).toBe('APPROVED');
      expect(servantPresetRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);

      const partialRes = await svc.updateSimRole('971501234567', { features: { DOCUMENT_COLLECTION: true } }, 'admin-1');
      expect(partialRes.ok).toBe(true);
      expect(partialRes.data?.features.OWNER_CONTACT_UNMASK).toBe(true);
      expect(partialRes.data?.features.DOCUMENT_COLLECTION).toBe(true);

      const digestUpdated = await svc.updateSnapshotDigest('971501234567', 'abc123');
      expect(digestUpdated?.snapshotSha256).toBe('abc123');
      expect((await svc.removeUnlockedSimPolicy(FLEET_MASTER_PHONE_DIGITS)).statusCode).toBe(403);
      expect((await svc.removeUnlockedSimPolicy('971501234567')).statusCode).toBe(200);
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
