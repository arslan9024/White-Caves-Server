import { describe, expect, it } from 'vitest';
import {
  computeDownwardCascade,
  computeUpwardRollup,
  transitionLifecycleNode,
} from './lifecycleEngine.fp.js';
import type { LifecycleNode } from './lifecycle.types.js';

const ROOT_NODE: LifecycleNode = {
  id: 'DEPT-09',
  parentId: 'MD-01',
  rootId: 'MD-01',
  actorId: 'lyra-vance',
  stage: 'ACTIVE',
  ownScore: 100,
};

describe('lifecycleEngine.fp', () => {
  it('transitions valid stages and blocks invalid transitions', () => {
    const okRes = transitionLifecycleNode(ROOT_NODE, 'COMPLETED');
    expect(okRes.ok).toBe(true);
    expect(okRes.data?.stage).toBe('COMPLETED');

    const badRes = transitionLifecycleNode(okRes.data!, 'ACTIVE');
    expect(badRes.ok).toBe(false);
    expect(badRes.status).toBe('INVALID_TRANSITION');
  });

  it('cascades PAUSED_BLOCKED downward to ACTIVE children', () => {
    const pausedParent: LifecycleNode = { ...ROOT_NODE, stage: 'PAUSED_BLOCKED' };
    const children: LifecycleNode[] = [
      { id: 'TASK-1', parentId: 'DEPT-09', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 80 },
      { id: 'TASK-2', parentId: 'DEPT-09', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'COMPLETED', ownScore: 100 },
    ];
    const res = computeDownwardCascade(pausedParent, children);
    expect(res.ok).toBe(true);
    expect(res.data?.pausedChildIds).toEqual(['TASK-1']);
  });

  it('computes 30/70 upward rollup score', () => {
    const children: LifecycleNode[] = [
      { id: 'TASK-1', parentId: 'DEPT-09', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 80 },
      { id: 'TASK-2', parentId: 'DEPT-09', rootId: 'MD-01', actorId: 'lyra-vance', stage: 'ACTIVE', ownScore: 60 },
    ];
    const res = computeUpwardRollup(ROOT_NODE, children);
    expect(res.ok).toBe(true);
    expect(res.data?.subtreeScore).toBe(70);
    expect(res.data?.combinedScore).toBe(79);
  });
});
