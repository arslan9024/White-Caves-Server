/**
 * @file whiteCavesLifecycleTopology.fp.ts
 * @description Pure helper to seed the full Root-to-Leaf White Caves lifecycle topology into LifecycleGraphService.
 */

import { WHITE_CAVES_LIFECYCLE_SEED_NODES } from './whiteCavesLifecycleTopology.constants.js';
import type { LifecycleOpResult } from './lifecycle.types.js';
import type { LifecycleGraphService } from './lifecycleGraph.service.js';

export function seedWhiteCavesLifecycleTopology(
  graph: LifecycleGraphService
): LifecycleOpResult<{ seededCount: number }> {
  for (const node of WHITE_CAVES_LIFECYCLE_SEED_NODES) {
    graph.registerNode(node);
  }
  return {
    ok: true,
    status: 'TOPOLOGY_SEEDED',
    data: { seededCount: WHITE_CAVES_LIFECYCLE_SEED_NODES.length },
  };
}
