/**
 * @file lifecycleGraph.service.ts
 * @description OOP service layer for White Caves Root-to-Leaf Connected Lifecycle Graph (AEG-042).
 */

import {
  computeDownwardCascade,
  computeUpwardRollup,
  transitionLifecycleNode,
} from './lifecycleEngine.fp.js';
import type {
  LifecycleNode,
  LifecycleOpResult,
  LifecycleRollupResult,
  LifecycleStage,
} from './lifecycle.types.js';

export class LifecycleGraphService {
  private readonly nodes = new Map<string, LifecycleNode>();

  public registerNode(node: LifecycleNode): LifecycleOpResult<LifecycleNode> {
    this.nodes.set(node.id, node);
    return { ok: true, status: 'REGISTERED', data: node };
  }

  public getNode(id: string): LifecycleNode | undefined {
    return this.nodes.get(id);
  }

  public transitionNode(
    id: string,
    nextStage: LifecycleStage
  ): LifecycleOpResult<{ node: LifecycleNode; pausedChildIds: readonly string[] }> {
    const existing = this.nodes.get(id);
    if (!existing) {
      return { ok: false, status: 'NOT_FOUND', error: `Lifecycle node ${id} not found` };
    }

    const transition = transitionLifecycleNode(existing, nextStage);
    if (!transition.ok || !transition.data) {
      return { ok: false, status: transition.status, error: transition.error };
    }

    this.nodes.set(id, transition.data);
    const cascade = computeDownwardCascade(transition.data, Array.from(this.nodes.values()));
    const pausedChildIds = cascade.data?.pausedChildIds ?? [];

    for (const childId of pausedChildIds) {
      const child = this.nodes.get(childId);
      if (child) {
        this.nodes.set(childId, { ...child, stage: 'PAUSED_BLOCKED' });
      }
    }

    return {
      ok: true,
      status: transition.status,
      data: { node: transition.data, pausedChildIds },
    };
  }

  public getRollup(id: string): LifecycleOpResult<LifecycleRollupResult> {
    const node = this.nodes.get(id);
    if (!node) {
      return { ok: false, status: 'NOT_FOUND', error: `Lifecycle node ${id} not found` };
    }
    return computeUpwardRollup(node, Array.from(this.nodes.values()));
  }
}
