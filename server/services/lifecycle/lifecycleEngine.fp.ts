/**
 * @file lifecycleEngine.fp.ts
 * @description Pure functional Root-to-Leaf Connected Lifecycle Engine (AEG-042 / TURING-RETURN-STATUS-022).
 */

import {
  ALLOWED_LIFECYCLE_TRANSITIONS,
  LIFECYCLE_ROLLUP_WEIGHTS,
} from './lifecycle.constants.js';
import type {
  LifecycleCascadeResult,
  LifecycleNode,
  LifecycleOpResult,
  LifecycleRollupResult,
  LifecycleStage,
} from './lifecycle.types.js';

export function canTransitionLifecycle(from: LifecycleStage, to: LifecycleStage): boolean {
  return ALLOWED_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export function transitionLifecycleNode(
  node: LifecycleNode,
  nextStage: LifecycleStage
): LifecycleOpResult<LifecycleNode> {
  if (!canTransitionLifecycle(node.stage, nextStage)) {
    return {
      ok: false,
      status: 'INVALID_TRANSITION',
      error: `Cannot transition ${node.id} from ${node.stage} to ${nextStage}`,
    };
  }
  return {
    ok: true,
    status: 'TRANSITIONED',
    data: { ...node, stage: nextStage },
  };
}

export function computeDownwardCascade(
  parent: LifecycleNode,
  children: readonly LifecycleNode[]
): LifecycleOpResult<LifecycleCascadeResult> {
  if (parent.stage !== 'PAUSED_BLOCKED') {
    return {
      ok: true,
      status: 'NO_CASCADE_REQUIRED',
      data: { parentId: parent.id, pausedChildIds: [] },
    };
  }
  const pausedChildIds = children
    .filter((c) => c.parentId === parent.id && c.stage === 'ACTIVE')
    .map((c) => c.id);
  return {
    ok: true,
    status: 'CASCADE_PAUSED',
    data: { parentId: parent.id, pausedChildIds },
  };
}

export function computeUpwardRollup(
  node: LifecycleNode,
  children: readonly LifecycleNode[]
): LifecycleOpResult<LifecycleRollupResult> {
  const directChildren = children.filter((c) => c.parentId === node.id);
  const subtreeScore =
    directChildren.length === 0
      ? node.ownScore
      : directChildren.reduce((sum, c) => sum + c.ownScore, 0) / directChildren.length;
  const combinedScore = Number(
    (
      node.ownScore * LIFECYCLE_ROLLUP_WEIGHTS.OWN +
      subtreeScore * LIFECYCLE_ROLLUP_WEIGHTS.SUBTREE
    ).toFixed(2)
  );
  return {
    ok: true,
    status: 'ROLLUP_COMPUTED',
    data: { nodeId: node.id, ownScore: node.ownScore, subtreeScore, combinedScore },
  };
}
