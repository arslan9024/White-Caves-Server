/**
 * @file server/services/ontology/__tests__/actorMobility.integration.test.ts
 * @description Integration tests for ActorMobilityService (PROMOTE/DEMOTE/TRANSFER, capacity overflow, Floor_13/AEG-002 guardrails, AEG-043-P masking).
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  ActorMobilityService,
  actorMobilityService,
  maskSensitiveMetadata,
} from '../actorMobility.service';
import { buildActorMobilityAuditCreateInput } from '../actorMobilityAudit.fp';
import { TIER_CAPACITY_LIMITS } from '../actorRankMobility.fp';

describe('ActorMobilityService Integration', () => {
  beforeEach(() => {
    actorMobilityService.resetForTesting();
  });

  it('promotes SUPERVISOR -> AMGR, releases JIT Workstation, and increments cacheVersion', async () => {
    const initialVersion = actorMobilityService.getCacheVersion();
    const res = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'PROMOTE_ACTOR',
      targetObjectId: 'SEC-06-01-01',
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.actor?.rankTier).toBe('AMGR');
    expect(res.actor?.rbacRole).toBe('ROLE_ASSISTANT_MANAGER');
    expect(res.releasedWorkstationId).toBe('WS-SEC-06-01-01-EMP-CLAIRE');
    expect(actorMobilityService.getCacheVersion()).toBe(initialVersion + 1);
  });

  it('demotes AMGR -> SUPERVISOR and materializes a JIT Workstation', async () => {
    await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'PROMOTE_ACTOR',
      targetObjectId: 'SEC-06-01-01',
    });

    const demoted = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'DEMOTE_ACTOR',
      targetObjectId: 'SEC-06-01-02',
    });

    expect(demoted.ok).toBe(true);
    expect(demoted.status).toBe(200);
    expect(demoted.actor?.rankTier).toBe('SUPERVISOR');
    expect(demoted.materializedWorkstationId).toBe('WS-SEC-06-01-02-EMP-CLAIRE');
  });

  it('transfers SUPERVISOR to a new section and updates stationedAtObjectId', async () => {
    const transferred = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'TRANSFER_ACTOR',
      targetObjectId: 'SEC-06-01-03',
    });

    expect(transferred.ok).toBe(true);
    expect(transferred.status).toBe(200);
    expect(transferred.actor?.stationedAtObjectId).toBe('SEC-06-01-03');
    expect(transferred.materializedWorkstationId).toBe('WS-SEC-06-01-03-EMP-CLAIRE');
  });

  it('rejects promotion when target tier occupancy is at full capacity (409)', async () => {
    actorMobilityService.resetForTesting({
      actors: {
        'EMP-CLAIRE': {
          employeeId: 'EMP-CLAIRE',
          rankTier: 'SUPERVISOR',
          stationedAtObjectId: 'SEC-06-01-01',
          workstationId: 'WS-SEC-06-01-01-EMP-CLAIRE',
          rbacRole: 'ROLE_SUPERVISOR',
          historicalXp: 1200,
          dealIds: [],
          auditIds: [],
        },
      },
      objectOccupancy: {
        'SEC-06-01-01': 1,
        'DIV-06-01': TIER_CAPACITY_LIMITS.AMGR,
      },
      materializedWorkstations: {
        'WS-SEC-06-01-01-EMP-CLAIRE': 'EMP-CLAIRE',
      },
    });

    const res = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'PROMOTE_ACTOR',
      targetObjectId: 'DIV-06-01',
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe(409);
    expect(res.error).toContain('full capacity');
  });

  it('blocks mutations on Floor_13, ManagingDirector, and Zoe (AEG-002)', async () => {
    const floor13 = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'TRANSFER_ACTOR',
      targetObjectId: 'Floor_13',
    });
    expect(floor13.ok).toBe(false);
    expect(floor13.status).toBe(403);

    const md = await actorMobilityService.executeMobility({
      employeeId: 'ManagingDirector',
      action: 'DEMOTE_ACTOR',
      targetObjectId: 'SEC-01-01-01',
    });
    expect(md.ok).toBe(false);
    expect(md.status).toBe(403);

    const zoe = await actorMobilityService.executeMobility({
      employeeId: 'Zoe',
      action: 'PROMOTE_ACTOR',
      targetObjectId: 'Floor_01',
    });
    expect(zoe.ok).toBe(false);
    expect(zoe.status).toBe(403);
  });

  it('masks sensitive AEG-043-P fields in metadata', () => {
    const masked = maskSensitiveMetadata({
      employeeId: 'EMP-CLAIRE',
      doorNumber: '402B',
      plotNumber: 'PLT-991',
      sdNumber: 'SD-882',
      municipalityNo: 'MUN-771',
      dewaPremiseNo: 'DEWA-551',
      ownerPhone: '+971501234567',
    });

    expect(masked.doorNumber).toBe('***MASKED(AEG-043-P)***');
    expect(masked.plotNumber).toBe('***MASKED(AEG-043-P)***');
    expect(masked.sdNumber).toBe('***MASKED(AEG-043-P)***');
    expect(masked.municipalityNo).toBe('***MASKED(AEG-043-P)***');
    expect(masked.dewaPremiseNo).toBe('***MASKED(AEG-043-P)***');
    expect(masked.ownerPhone).toBe('***MASKED(AEG-043-P)***');
  });

  it('strips raw phone and email strings in ActorMobilityAudit payloads (AEG-043-P)', () => {
    const payload = buildActorMobilityAuditCreateInput({
      actorId: 'EMP-CLAIRE',
      actionType: 'PROMOTE_ACTOR',
      previousRank: 'SUPERVISOR',
      newRank: 'AMGR',
      departmentId: 'UNIT-06-01-01',
      actorLabel: 'Claire claire.personal@gmail.com',
      performedBy: 'MD-01 +971501234567',
      reason: 'Promoted by arslan@whitecaves.ae via +971 50 999 8888',
    });

    expect(payload.actorLabelMasked).not.toContain('claire.personal@gmail.com');
    expect(payload.performedByMasked).not.toContain('+971501234567');
    expect(payload.reasonMasked).not.toContain('arslan@whitecaves.ae');
    expect(payload.reasonMasked).not.toContain('+971 50 999 8888');
    expect(payload.actorLabelMasked).toContain('***MASKED(AEG-043-P)***');
  });

  it('persists mobility audit records across service re-instantiation (simulated restart)', async () => {
    const res = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'PROMOTE_ACTOR',
      targetObjectId: 'UNIT-06-01-01',
      performedBy: 'MD-01',
    });
    expect(res.ok).toBe(true);

    const freshService = new ActorMobilityService();
    const history = await freshService.getMobilityHistory('EMP-CLAIRE');
    expect(history.length).toBeGreaterThanOrEqual(1);
    expect(history[0].employeeId).toBe('EMP-CLAIRE');
    expect(history[0].action).toBe('PROMOTE_ACTOR');
  });
});
