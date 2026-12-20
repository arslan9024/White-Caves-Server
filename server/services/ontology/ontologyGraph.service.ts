/**
 * @file server/services/ontology/ontologyGraph.service.ts
 * @description OOP service orchestrating paginated ontology slices & RUP triad projections.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP for orchestration), AEG-047 (Strict TypeScript)
 */

import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../database.js';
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
import {
  hydrateActorNodesOverlay,
  hydrateActorRelationEdges,
  type HydratedActorRecord,
} from './actorHydration.fp.js';

export interface OntologySliceQuery {
  parentId?: string;
  domain?: RegistryDomain;
  workforceType?: EmployeeWorkforceType;
  tierLevel?: number;
  cursor?: string;
  limit?: number;
}

export class OntologyGraphService {
  private readonly prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? defaultPrisma;
  }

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

  private async loadHydratedActorsFromPrismaSafe(): Promise<readonly HydratedActorRecord[]> {
    try {
      const [profiles, assignments] = await Promise.all([
        this.prisma.employeeProfile.findMany({
          where: { personaCode: { not: null } },
          select: {
            userId: true,
            personaCode: true,
            tierLevel: true,
            department: true,
            workforceType: true,
            seatStatus: true,
          },
          take: 200,
        }),
        this.prisma.roleAssignment.findMany({
          where: { isActiveRotation: true },
          select: {
            userId: true,
            departmentCode: true,
            roleName: true,
            operationalLevel: true,
            floorNumber: true,
          },
          take: 200,
        }),
      ]);

      const assignmentByUserId = new Map(assignments.map((a) => [a.userId, a]));
      const records: HydratedActorRecord[] = [];
      for (const p of profiles) {
        if (!p.personaCode) continue;
        const role = assignmentByUserId.get(p.userId);
        records.push({
          personaCode: p.personaCode,
          tierLevel: p.tierLevel,
          stationedAtObjectId: p.department ?? role?.departmentCode ?? 'REG_EMPLOYEES',
          departmentCode: role?.departmentCode,
          roleName: role?.roleName,
          floorNumber: role?.floorNumber,
          workforceType: p.workforceType === 'AI' ? 'AI' : 'HUMAN',
          seatStatus: p.seatStatus,
        });
      }
      return records;
    } catch {
      return [];
    }
  }

  public async getActorsSlice(query: OntologySliceQuery): Promise<PaginatedOntologySlice> {
    const cursorNum = Number.parseInt(query.cursor ?? '0', 10) || 0;
    const flyweight = synthesizeFlyweightSeats({
      departmentId: query.parentId ?? 'DEPT_01',
      workforceType: query.workforceType ?? 'HUMAN',
      tierLevel: query.tierLevel ?? 3,
      cursor: cursorNum,
      limit: query.limit ?? 25,
    });

    const dbRecords = await this.loadHydratedActorsFromPrismaSafe();
    const hydratedNodes = hydrateActorNodesOverlay(flyweight.nodes, dbRecords);

    return {
      nodes: hydratedNodes,
      edges: flyweight.edges,
      nextCursor: flyweight.nextCursor,
      totalCount: Math.max(flyweight.totalCount, hydratedNodes.length),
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

  public async getRelationsForNodeHydrated(nodeId: string): Promise<RupTriadResponse> {
    const baseTriad = projectRupTriadForNode(nodeId);
    const dbRecords = await this.loadHydratedActorsFromPrismaSafe();
    return hydrateActorRelationEdges(nodeId, baseTriad, dbRecords);
  }
}

export const ontologyGraphService = new OntologyGraphService();
