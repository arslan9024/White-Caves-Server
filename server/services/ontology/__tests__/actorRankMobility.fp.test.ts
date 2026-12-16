/**
 * @file server/services/ontology/__tests__/actorRankMobility.fp.test.ts
 * @description Unit tests for WhiteCaves DAG root/registries and rankTier mobility (PROMOTE/DEMOTE/TRANSFER).
 */

import { describe, expect, it } from 'vitest';
import {
  demoteActor,
  promoteActor,
  transferActor,
  type MobilityState,
} from '../actorRankMobility.fp.js';
import {
  ONTOLOGY_ROOT_EDGES,
  ONTOLOGY_ROOT_NODES,
} from '../ontologyBranches.data.js';

describe('WhiteCaves DAG Root & 7 Shared Level 2 Registries', () => {
  it('uses WhiteCaves as Level 0 root with TheHub, AICCSanctum, Floor_13, OperationalFloors, and 7 shared registries', () => {
    const root = ONTOLOGY_ROOT_NODES.find((n) => n.id === 'WHITE_CAVES_ROOT');
    expect(root?.label).toBe('WhiteCaves');
    expect(root?.tierLevel).toBe(0);

    const nodeIds = new Set(ONTOLOGY_ROOT_NODES.map((n) => n.id));
    expect(nodeIds.has('BRANCH_THE_HUB')).toBe(true);
    expect(nodeIds.has('BRANCH_AICC_SANCTUM')).toBe(true);
    expect(nodeIds.has('FLOOR_13_MD_OFFICE')).toBe(true);
    expect(nodeIds.has('OPERATIONAL_FLOORS')).toBe(true);

    const sharedRegistries = [
      'REG_DEPARTMENTS',
      'REG_ROLES',
      'REG_EMPLOYEES',
      'REG_PROPERTIES',
      'REG_STAKEHOLDERS',
      'REG_LEADS',
      'REG_DEALS',
    ];
    for (const regId of sharedRegistries) {
      expect(nodeIds.has(regId)).toBe(true);
      const hasHubEdge = ONTOLOGY_ROOT_EDGES.some(
        (e) => e.source === 'BRANCH_THE_HUB' && e.target === regId
      );
      const hasAiccEdge = ONTOLOGY_ROOT_EDGES.some(
        (e) => e.source === 'BRANCH_AICC_SANCTUM' && e.target === regId
      );
      expect(hasHubEdge).toBe(true);
      expect(hasAiccEdge).toBe(true);
    }
  });
});

describe('actorRankMobility.fp', () => {
  const baseState: MobilityState = {
    actors: {
      'EMP-CLAIRE': {
        employeeId: 'EMP-CLAIRE',
        rankTier: 'SUPERVISOR',
        stationedAtObjectId: 'SEC-06-01-01',
        workstationId: 'WS-SEC-06-01-01-EMP-CLAIRE',
        rbacRole: 'ROLE_SUPERVISOR',
        historicalXp: 2500,
        dealIds: ['DEAL-101'],
        auditIds: ['AUDIT-01'],
      },
    },
    objectOccupancy: {
      'SEC-06-01-01': 1,
      'DIV-06-01': 2,
    },
    materializedWorkstations: {
      'WS-SEC-06-01-01-EMP-CLAIRE': 'EMP-CLAIRE',
    },
  };

  it('promotes SUPERVISOR -> AMGR, releases JIT Workstation, and preserves historical XP/deals', () => {
    const res = promoteActor(baseState, 'EMP-CLAIRE', 'DIV-06-01');
    expect(res.ok).toBe(true);
    expect(res.releasedWorkstationId).toBe('WS-SEC-06-01-01-EMP-CLAIRE');
    expect(res.state.actors['EMP-CLAIRE'].rankTier).toBe('AMGR');
    expect(res.state.actors['EMP-CLAIRE'].rbacRole).toBe('ROLE_ASSISTANT_MANAGER');
    expect(res.state.actors['EMP-CLAIRE'].workstationId).toBeNull();
    expect(res.state.actors['EMP-CLAIRE'].historicalXp).toBe(2500);
    expect(res.state.actors['EMP-CLAIRE'].dealIds).toEqual(['DEAL-101']);
    expect(res.state.materializedWorkstations['WS-SEC-06-01-01-EMP-CLAIRE']).toBeUndefined();
  });

  it('demotes AMGR -> SUPERVISOR and materializes a JIT Workstation', () => {
    const promoted = promoteActor(baseState, 'EMP-CLAIRE', 'DIV-06-01');
    const demoted = demoteActor(promoted.state, 'EMP-CLAIRE', 'SEC-06-01-02');
    expect(demoted.ok).toBe(true);
    expect(demoted.materializedWorkstationId).toBe('WS-SEC-06-01-02-EMP-CLAIRE');
    expect(demoted.state.actors['EMP-CLAIRE'].rankTier).toBe('SUPERVISOR');
    expect(demoted.state.actors['EMP-CLAIRE'].rbacRole).toBe('ROLE_SUPERVISOR');
    expect(
      demoted.state.materializedWorkstations['WS-SEC-06-01-02-EMP-CLAIRE']
    ).toBe('EMP-CLAIRE');
  });

  it('enforces capacity guardrails (e.g. 9 supervisors per Section)', () => {
    const fullSectionState: MobilityState = {
      ...baseState,
      objectOccupancy: {
        ...baseState.objectOccupancy,
        'SEC-06-01-99': 9,
      },
    };
    const res = transferActor(fullSectionState, 'EMP-CLAIRE', 'SEC-06-01-99');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('full capacity (9/9)');
  });
});
