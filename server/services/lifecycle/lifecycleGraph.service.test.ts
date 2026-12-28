import { describe, expect, it } from 'vitest';
import { LifecycleGraphService } from './lifecycleGraph.service.js';

describe('LifecycleGraphService', () => {
  it('registers nodes, cascades PAUSED_BLOCKED downward, and computes 30/70 rollup', () => {
    const graph = new LifecycleGraphService();
    graph.registerNode({
      id: 'DEPT-09',
      parentId: 'MD-01',
      rootId: 'MD-01',
      actorId: 'lyra-vance',
      stage: 'ACTIVE',
      ownScore: 100,
    });
    graph.registerNode({
      id: 'TASK-1',
      parentId: 'DEPT-09',
      rootId: 'MD-01',
      actorId: 'lyra-vance',
      stage: 'ACTIVE',
      ownScore: 80,
    });

    const rollup = graph.getRollup('DEPT-09');
    expect(rollup.ok).toBe(true);
    expect(rollup.data?.combinedScore).toBe(86);

    const res = graph.transitionNode('DEPT-09', 'PAUSED_BLOCKED');
    expect(res.ok).toBe(true);
    expect(res.data?.pausedChildIds).toEqual(['TASK-1']);
    expect(graph.getNode('TASK-1')?.stage).toBe('PAUSED_BLOCKED');
  });
});
