/**
 * @file server/services/ontology/projectors/bhaktiFlyweight.fp.ts
 * @description Pure FP generator (1 -> 12 -> 108 -> 1,296 -> 11,664) synthesizing [Open] Flyweight seats on demand.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP), AEG-047 (Strict TypeScript)
 */

import type { EmployeeWorkforceType } from '../../../../shared/contracts/ontologyDomain.contract.js';
import type {
  OntologyEdge,
  OntologyNode,
} from '../../../../shared/contracts/ontologyRelation.contract.js';

export interface FlyweightSliceParams {
  departmentId: string;
  workforceType: EmployeeWorkforceType;
  tierLevel: number;
  cursor: number;
  limit: number;
}

export interface FlyweightSliceResult {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
  nextCursor: string | null;
  totalCount: number;
}

const TIER_TOTAL_CAPACITY: Record<number, number> = {
  1: 1,     // MD
  2: 12,    // Directors
  3: 108,   // Managers (9 per Director)
  4: 1296,  // Assistant Managers (12 per Manager)
  5: 11664, // Supervisors (9 per Assistant Manager)
};

const TIER_ROLE_LABEL: Record<number, string> = {
  1: 'Managing Director',
  2: 'Director',
  3: 'Manager',
  4: 'Assistant Manager',
  5: 'Supervisor',
};

export function synthesizeFlyweightSeats(
  params: FlyweightSliceParams,
): FlyweightSliceResult {
  const { departmentId, workforceType, tierLevel, cursor, limit } = params;
  const totalForTier = TIER_TOTAL_CAPACITY[tierLevel] ?? 108;
  const perDeptCapacity = Math.max(1, Math.floor(totalForTier / 12));
  const safeCursor = Math.max(0, cursor);
  const safeLimit = Math.min(Math.max(1, limit), 100);
  const end = Math.min(safeCursor + safeLimit, perDeptCapacity);

  const roleLabel = TIER_ROLE_LABEL[tierLevel] ?? 'Seat';
  const branchScope = workforceType === 'AI' ? 'AICC_SANCTUM' : 'THE_HUB';

  const nodes: OntologyNode[] = [];
  const edges: OntologyEdge[] = [];

  for (let idx = safeCursor; idx < end; idx += 1) {
    const seatNum = idx + 1;
    const nodeId = `FLYWEIGHT_${departmentId}_${workforceType}_T${tierLevel}_${seatNum}`;
    nodes.push({
      id: nodeId,
      kind: 'ACTOR',
      domain: 'EMPLOYEES',
      branchScope,
      tierLevel,
      label: `[Open] ${roleLabel} #${seatNum}`,
      subtitle: `${departmentId} · ${workforceType} · Tier ${tierLevel}`,
      isVacant: true,
      meta: {
        workforceType,
        seatStatus: 'VACANT',
        departmentId,
      },
    });

    edges.push({
      id: `edge-${departmentId}-${nodeId}`,
      source: nodeId,
      target: departmentId,
      sourceKind: 'ACTOR',
      targetKind: 'OBJECT',
      verb: 'REPORTS_TO',
    });
  }

  return {
    nodes,
    edges,
    nextCursor: end < perDeptCapacity ? String(end) : null,
    totalCount: perDeptCapacity,
  };
}
