/**
 * @file whiteCavesLifecycleTopology.constants.ts
 * @description Canonical Root-to-Leaf lifecycle node definitions from MD-01 down to Linda Pairing.
 */

import type { LifecycleNode } from './lifecycle.types.js';

export const WHITE_CAVES_LIFECYCLE_SEED_NODES: readonly LifecycleNode[] = [
  { id: 'MD-01', parentId: null, rootId: 'MD-01', actorId: 'arslan-malik', stage: 'ACTIVE', ownScore: 100 },
  { id: 'AI-ZOE-COO', parentId: 'MD-01', rootId: 'MD-01', actorId: 'zoe-coo-001', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-01', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-01', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-02', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-02', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-03', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-03', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-04', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-04', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-05', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-05', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-06', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-06', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-07', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-07', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-08', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-08', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-09', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-10', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-10', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-11', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-11', stage: 'ACTIVE', ownScore: 100 },
  { id: 'DEPT-12', parentId: 'AI-ZOE-COO', rootId: 'MD-01', actorId: 'zoe-dir-12', stage: 'ACTIVE', ownScore: 100 },
  { id: 'LINDA-ENGINE', parentId: 'DEPT-09', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 100 },
  { id: 'LINDA-FLEET', parentId: 'LINDA-ENGINE', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 100 },
  { id: 'LINDA-PAIRING', parentId: 'LINDA-FLEET', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 100 },
] as const;
