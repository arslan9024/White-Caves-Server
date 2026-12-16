/**
 * @file server/services/ontology/ontologyGraph.service.ts
 * @description OOP service orchestrating paginated ontology slices & RUP triad projections.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP for orchestration), AEG-047 (Strict TypeScript)
 */

import type {
  EmployeeWorkforceType,
  RegistryDomain,
} from '../../../shared/contracts/ontologyDomain.contract.js';
import type {
  PaginatedOntologySlice,
  RupTriadResponse,
} from '../../../shared/contracts/ontologyRelation.contract.js';
import {
  ONTOLOGY_ROOT_EDGES,
  ONTOLOGY_ROOT_NODES,
} from './ontologyBranches.data.js';
import {
  DEPARTMENT_ONTOLOGY_EDGES,
  DEPARTMENT_ONTOLOGY_NODES,
} from './ontologyDepartments.data.js';
import { synthesizeFlyweightSeats } from './projectors/bhaktiFlyweight.fp.js';
import {
  buildRupActionSwimlane,
  projectRupTriadForNode,
} from './projectors/rupActionRealization.fp.js';

export interface OntologySliceQuery {
  parentId?: string;
  domain?: RegistryDomain;
  workforceType?: EmployeeWorkforceType;
  tierLevel?: number;
  cursor?: string;
  limit?: number;
}

export class OntologyGraphService {
  public getObjectsSlice(query: OntologySliceQuery): PaginatedOntologySlice {
    const parentId = query.parentId ?? null;
    const limit = Math.min(Math.max(1, query.limit ?? 50), 100);

    if (!parentId || parentId === 'WHITE_CAVES_ROOT') {
      return {
        nodes: [...ONTOLOGY_ROOT_NODES],
        edges: [...ONTOLOGY_ROOT_EDGES],
        nextCursor: null,
        totalCount: ONTOLOGY_ROOT_NODES.length,
        parentId,
        depth: 0,
      };
    }

    if (parentId === 'REG_DEPARTMENTS') {
      return {
        nodes: [...DEPARTMENT_ONTOLOGY_NODES],
        edges: [...DEPARTMENT_ONTOLOGY_EDGES],
        nextCursor: null,
        totalCount: DEPARTMENT_ONTOLOGY_NODES.length,
        parentId,
        depth: 3,
      };
    }

    const cursorNum = Number.parseInt(query.cursor ?? '0', 10) || 0;
    const flyweight = synthesizeFlyweightSeats({
      departmentId: parentId,
      workforceType: query.workforceType ?? 'HUMAN',
      tierLevel: query.tierLevel ?? 5,
      cursor: cursorNum,
      limit,
    });

    return {
      nodes: flyweight.nodes,
      edges: flyweight.edges,
      nextCursor: flyweight.nextCursor,
      totalCount: flyweight.totalCount,
      parentId,
      depth: 4,
    };
  }

  public getActorsSlice(query: OntologySliceQuery): PaginatedOntologySlice {
    const cursorNum = Number.parseInt(query.cursor ?? '0', 10) || 0;
    const flyweight = synthesizeFlyweightSeats({
      departmentId: query.parentId ?? 'DEPT_01',
      workforceType: query.workforceType ?? 'HUMAN',
      tierLevel: query.tierLevel ?? 3,
      cursor: cursorNum,
      limit: query.limit ?? 25,
    });

    return {
      nodes: flyweight.nodes,
      edges: flyweight.edges,
      nextCursor: flyweight.nextCursor,
      totalCount: flyweight.totalCount,
      parentId: query.parentId ?? 'REG_EMPLOYEES',
      depth: 3,
    };
  }

  public getActionsSlice(): PaginatedOntologySlice {
    const swimlane = buildRupActionSwimlane();
    return {
      nodes: swimlane.nodes,
      edges: swimlane.edges,
      nextCursor: null,
      totalCount: swimlane.nodes.length,
      parentId: 'RUP_ACTIONS_ROOT',
      depth: 1,
    };
  }

  public getRelationsForNode(nodeId: string): RupTriadResponse {
    return projectRupTriadForNode(nodeId);
  }
}

export const ontologyGraphService = new OntologyGraphService();
