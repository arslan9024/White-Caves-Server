/**
 * @file server/services/ontology/__tests__/actorHydration.test.ts
 * @description Unit & integration tests for Prisma actor hydration overlay, sparse-DB fallback,
 *   and AEG-043-P masking on mobility audit logs.
 */

import { describe, expect, it, beforeEach } from 'vitest';
import {
  formatMaskedMobilityAuditEntry,
  hydrateActorNodesOverlay,
  hydrateActorRelationEdges,
  maskAeg043pRecord,
  tierLevelToRankTier,
} from '../actorHydration.fp.js';
import { actorMobilityService } from '../actorMobility.service.js';
import type { OntologyNode, RupTriadResponse } from '../../../../shared/contracts/ontologyRelation.contract.js';

describe('actorHydration.fp', () => {
  it('maps tierLevel to RankTier', () => {
    expect(tierLevelToRankTier(2)).toBe('DIRECTOR');
    expect(tierLevelToRankTier(3)).toBe('MANAGER');
    expect(tierLevelToRankTier(4)).toBe('AMGR');
    expect(tierLevelToRankTier(5)).toBe('SUPERVISOR');
  });

  it('preserves baseline nodes when DB records are sparse/empty', () => {
    const baseline: OntologyNode[] = [
      {
        id: 'Floor_13',
        kind: 'ACTOR',
        domain: 'EMPLOYEES',
        branchScope: 'THE_HUB',
        tierLevel: 1,
        label: 'ManagingDirector',
      },
      {
        id: 'EMP-CLAIRE',
        kind: 'ACTOR',
        domain: 'EMPLOYEES',
        branchScope: 'THE_HUB',
        tierLevel: 5,
        label: 'Claire Sinclair',
      },
    ];

    const result = hydrateActorNodesOverlay(baseline, []);
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('Floor_13');
    expect(result[1].tierLevel).toBe(5);
  });

  it('overlays persisted rankTier and stationedAtObjectId onto matching nodes', () => {
    const baseline: OntologyNode[] = [
      {
        id: 'EMP-CLAIRE',
        kind: 'ACTOR',
        domain: 'EMPLOYEES',
        branchScope: 'THE_HUB',
        tierLevel: 5,
        label: 'Claire Sinclair',
        meta: { personaCode: 'EMP-CLAIRE' },
      },
    ];

    const result = hydrateActorNodesOverlay(baseline, [
      {
        personaCode: 'EMP-CLAIRE',
        tierLevel: 4,
        stationedAtObjectId: 'UNIT-06-01-01',
      },
    ]);

    expect(result[0].tierLevel).toBe(4);
    expect(result[0].meta?.rankTier).toBe('AMGR');
    expect(result[0].meta?.stationedAtObjectId).toBe('UNIT-06-01-01');
    expect(result[0].meta?.hydratedFromPrisma).toBe(true);
  });

  it('updates STATIONED_AT edge in RupTriadResponse when DB record exists', () => {
    const baseTriad: RupTriadResponse = {
      focusNodeId: 'EMP-CLAIRE',
      nodes: [],
      edges: [
        {
          id: 'edge-old',
          source: 'EMP-CLAIRE',
          target: 'SEC-06-01-01',
          sourceKind: 'ACTOR',
          targetKind: 'OBJECT',
          verb: 'REPORTS_TO',
        },
      ],
      classifiedTier: 'INTERNAL',
    };

    const hydrated = hydrateActorRelationEdges('EMP-CLAIRE', baseTriad, [
      {
        personaCode: 'EMP-CLAIRE',
        tierLevel: 4,
        stationedAtObjectId: 'UNIT-06-01-01',
      },
    ]);

    expect(hydrated.edges).toHaveLength(1);
    expect(hydrated.edges[0].target).toBe('UNIT-06-01-01');
  });

  it('enforces AEG-043-P masking on sensitive fields in audit logs', () => {
    const masked = maskAeg043pRecord({
      doorNumber: '402',
      plotNumber: 'PLT-99',
      sdNumber: 'SD-123',
      municipalityNo: 'MUN-88',
      dewaPremiseNo: 'DEWA-77',
      ownerPhone: '+971500000000',
      safeField: 'OK',
    });

    expect(masked.doorNumber).toBe('***MASKED(AEG-043-P)***');
    expect(masked.plotNumber).toBe('***MASKED(AEG-043-P)***');
    expect(masked.sdNumber).toBe('***MASKED(AEG-043-P)***');
    expect(masked.municipalityNo).toBe('***MASKED(AEG-043-P)***');
    expect(masked.dewaPremiseNo).toBe('***MASKED(AEG-043-P)***');
    expect(masked.ownerPhone).toBe('***MASKED(AEG-043-P)***');
    expect(masked.safeField).toBe('OK');

    const entry = formatMaskedMobilityAuditEntry({
      auditId: 'AUD-1',
      employeeId: 'EMP-CLAIRE',
      action: 'PROMOTE_ACTOR',
      sourceTier: 'SUPERVISOR',
      targetTier: 'AMGR',
      sourceObjectId: 'SEC-06-01-01',
      targetObjectId: 'UNIT-06-01-01',
      timestamp: '2026-12-16T10:00:00.000Z',
      meta: { doorNumber: '101' },
    });

    expect(entry.performedBy).toBe('SYSTEM_SOVEREIGN');
    expect(entry.meta?.doorNumber).toBe('***MASKED(AEG-043-P)***');
  });
});

describe('ActorMobilityService audit history', () => {
  beforeEach(() => {
    actorMobilityService.resetForTesting();
  });

  it('records masked mobility audit history after PROMOTE_ACTOR', async () => {
    const res = await actorMobilityService.executeMobility({
      employeeId: 'EMP-CLAIRE',
      action: 'PROMOTE_ACTOR',
      targetObjectId: 'UNIT-06-01-01',
      performedBy: 'MD-01',
    });

    expect(res.ok).toBe(true);
    const history = await actorMobilityService.getMobilityHistory('EMP-CLAIRE');
    expect(history.length).toBeGreaterThanOrEqual(1);
    expect(history[0].action).toBe('PROMOTE_ACTOR');
    expect(history[0].sourceTier).toBe('SUPERVISOR');
    expect(history[0].targetTier).toBe('AMGR');
    expect(history[0].performedBy).toBe('MD-01');
  });
});
