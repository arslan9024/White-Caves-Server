/**
 * @file server/services/ontology/ontologyNodesPagination.fp.ts
 * @description Paginated Ontology Tree Node query & AEG-043-P masking (limit=36, max=108)
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Public Privacy Law), AEG-046 (Hybrid OOP/FP)
 */

import type { OntologyBranch } from '../../../shared/contracts/whiteCavesOntology';

export type OntologyBranchQuery = 'ALL' | OntologyBranch;
export type SlotStatus = 'ACTIVE' | 'VACANT';

export interface OntologyTreeNodeDto {
  readonly id: string;
  readonly parentId: string | null;
  readonly branch: OntologyBranch;
  readonly tier: 0 | 1 | 2 | 3 | 4;
  readonly materializedPath: string;
  readonly objectLabel: string;
  readonly actorName: string | null;
  readonly slotStatus: SlotStatus;
  readonly childCount: number;
}

export interface OntologyAncestorDto {
  readonly id: string;
  readonly label: string;
  readonly tier: 0 | 1 | 2 | 3 | 4;
}

export interface PaginatedOntologyNodesResponse {
  readonly items: readonly OntologyTreeNodeDto[];
  readonly nextCursor: string | null;
  readonly prevCursor: string | null;
  readonly totalChildren: number;
  readonly ancestors: readonly OntologyAncestorDto[];
}

export interface OntologyNodesQueryInput {
  readonly parentId?: string | null;
  readonly branch?: OntologyBranchQuery;
  readonly cursor?: string | null;
  readonly limit?: number;
  readonly q?: string | null;
}

const DEFAULT_LIMIT = 36;
const MAX_LIMIT = 108;

const STATIC_NODES: readonly OntologyTreeNodeDto[] = [
  {
    id: 'WHITE_CAVES',
    parentId: null,
    branch: 'THE_HUB',
    tier: 0,
    materializedPath: '/WHITE_CAVES',
    objectLabel: 'White Caves (Root)',
    actorName: 'Arslan Malik (MD)',
    slotStatus: 'ACTIVE',
    childCount: 2,
  },
  {
    id: 'THE_HUB',
    parentId: 'WHITE_CAVES',
    branch: 'THE_HUB',
    tier: 1,
    materializedPath: '/WHITE_CAVES/THE_HUB',
    objectLabel: 'The Hub (HQ — 13-Floor Tower)',
    actorName: 'Arslan Malik (MD)',
    slotStatus: 'ACTIVE',
    childCount: 12,
  },
  {
    id: 'AICC_SANCTUM',
    parentId: 'WHITE_CAVES',
    branch: 'AICC_SANCTUM',
    tier: 1,
    materializedPath: '/WHITE_CAVES/AICC_SANCTUM',
    objectLabel: 'AICC-Sanctum (AI Workforce Mesh)',
    actorName: 'Zoe (AI COO)',
    slotStatus: 'ACTIVE',
    childCount: 12,
  },
];

function buildDepartmentNodes(branch: OntologyBranch): readonly OntologyTreeNodeDto[] {
  const parentId = branch === 'AICC_SANCTUM' ? 'AICC_SANCTUM' : 'THE_HUB';
  const prefix = branch === 'AICC_SANCTUM' ? 'AI_DEPT' : 'DEPT';
  return Array.from({ length: 12 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const id = `${prefix}_${num}`;
    return {
      id,
      parentId,
      branch,
      tier: 2 as const,
      materializedPath: `/WHITE_CAVES/${parentId}/${id}`,
      objectLabel: `${branch === 'AICC_SANCTUM' ? 'AI Domain' : 'Department'} ${num}`,
      actorName: branch === 'AICC_SANCTUM' ? `AI Director ${num}` : `Director ${num}`,
      slotStatus: idx < 10 ? 'ACTIVE' : 'VACANT',
      childCount: 108,
    };
  });
}

function buildManagerSliceNodes(parentId: string): readonly OntologyTreeNodeDto[] {
  const isAi = parentId.startsWith('AI_');
  const branch: OntologyBranch = isAi ? 'AICC_SANCTUM' : 'THE_HUB';
  const rootBranchId = isAi ? 'AICC_SANCTUM' : 'THE_HUB';
  return Array.from({ length: 108 }, (_, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const id = `${parentId}_MGR_${num}`;
    return {
      id,
      parentId,
      branch,
      tier: 3 as const,
      materializedPath: `/WHITE_CAVES/${rootBranchId}/${parentId}/${id}`,
      objectLabel: `Division ${num}`,
      actorName: isAi ? `AI Manager ${num}` : `Manager ${num}`,
      slotStatus: idx % 9 === 8 ? 'VACANT' : 'ACTIVE',
      childCount: 12,
    };
  });
}

function buildUnitNodes(parentId: string): readonly OntologyTreeNodeDto[] {
  const isAi = parentId.startsWith('AI_');
  const branch: OntologyBranch = isAi ? 'AICC_SANCTUM' : 'THE_HUB';
  const parts = parentId.split('_MGR_');
  const deptId = parts[0] ?? 'DEPT_01';
  const rootBranchId = isAi ? 'AICC_SANCTUM' : 'THE_HUB';
  return Array.from({ length: 12 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const id = `${parentId}_AM_${num}`;
    return {
      id,
      parentId,
      branch,
      tier: 4 as const,
      materializedPath: `/WHITE_CAVES/${rootBranchId}/${deptId}/${parentId}/${id}`,
      objectLabel: `Unit ${num}`,
      actorName: isAi ? `AI Supervisor ${num}` : `Assistant Manager ${num}`,
      slotStatus: idx < 9 ? 'ACTIVE' : 'VACANT',
      childCount: 0,
    };
  });
}

function resolveChildrenForParent(parentId: string | null, branch: OntologyBranchQuery): readonly OntologyTreeNodeDto[] {
  if (!parentId || parentId === 'ROOT') {
    return STATIC_NODES.filter(n => n.id === 'WHITE_CAVES');
  }
  if (parentId === 'WHITE_CAVES') {
    const children = STATIC_NODES.filter(n => n.parentId === 'WHITE_CAVES');
    return branch === 'ALL' ? children : children.filter(n => n.branch === branch);
  }
  if (parentId === 'THE_HUB') {
    return branch === 'AICC_SANCTUM' ? [] : buildDepartmentNodes('THE_HUB');
  }
  if (parentId === 'AICC_SANCTUM') {
    return branch === 'THE_HUB' ? [] : buildDepartmentNodes('AICC_SANCTUM');
  }
  if (/^(AI_)?DEPT_\d{2}$/.test(parentId)) {
    return buildManagerSliceNodes(parentId);
  }
  if (/^(AI_)?DEPT_\d{2}_MGR_\d{3}$/.test(parentId)) {
    return buildUnitNodes(parentId);
  }
  return [];
}

function buildAncestors(parentId: string | null): readonly OntologyAncestorDto[] {
  if (!parentId || parentId === 'ROOT' || parentId === 'WHITE_CAVES') {
    return [{ id: 'WHITE_CAVES', label: 'White Caves', tier: 0 }];
  }
  const ancestors: OntologyAncestorDto[] = [{ id: 'WHITE_CAVES', label: 'White Caves', tier: 0 }];
  const isAi = parentId.startsWith('AI_');
  const branchId = isAi ? 'AICC_SANCTUM' : 'THE_HUB';
  ancestors.push({
    id: branchId,
    label: isAi ? 'AICC-Sanctum' : 'The Hub',
    tier: 1,
  });
  if (parentId === 'THE_HUB' || parentId === 'AICC_SANCTUM') {
    return ancestors;
  }
  const deptMatch = parentId.match(/^((?:AI_)?DEPT_\d{2})/);
  if (deptMatch) {
    ancestors.push({ id: deptMatch[1], label: deptMatch[1], tier: 2 });
  }
  const mgrMatch = parentId.match(/^((?:AI_)?DEPT_\d{2}_MGR_\d{3})/);
  if (mgrMatch) {
    ancestors.push({ id: mgrMatch[1], label: mgrMatch[1], tier: 3 });
  }
  return ancestors;
}

export function queryPaginatedOntologyNodes(input: OntologyNodesQueryInput): PaginatedOntologyNodesResponse {
  const limit = Math.min(Math.max(1, Number(input.limit) || DEFAULT_LIMIT), MAX_LIMIT);
  const offset = Math.max(0, Number(input.cursor ?? '0') || 0);
  const branch: OntologyBranchQuery = input.branch ?? 'ALL';
  const q = (input.q ?? '').trim().toLowerCase();

  let pool = resolveChildrenForParent(input.parentId ?? null, branch);

  if (q.length > 0 && (!input.parentId || input.parentId === 'WHITE_CAVES')) {
    const searchPool: OntologyTreeNodeDto[] = [
      ...STATIC_NODES,
      ...buildDepartmentNodes('THE_HUB'),
      ...buildDepartmentNodes('AICC_SANCTUM'),
    ];
    pool = searchPool.filter(node => {
      if (branch !== 'ALL' && node.branch !== branch) return false;
      return (
        node.id.toLowerCase().includes(q) ||
        node.objectLabel.toLowerCase().includes(q) ||
        (node.actorName ?? '').toLowerCase().includes(q)
      );
    });
  } else if (q.length > 0) {
    pool = pool.filter(
      node =>
        node.id.toLowerCase().includes(q) ||
        node.objectLabel.toLowerCase().includes(q) ||
        (node.actorName ?? '').toLowerCase().includes(q)
    );
  }

  const totalChildren = pool.length;
  const items = pool.slice(offset, offset + limit);
  const nextCursor = offset + limit < totalChildren ? String(offset + limit) : null;
  const prevCursor = offset > 0 ? String(Math.max(0, offset - limit)) : null;

  return {
    items,
    nextCursor,
    prevCursor,
    totalChildren,
    ancestors: buildAncestors(input.parentId ?? null),
  };
}
