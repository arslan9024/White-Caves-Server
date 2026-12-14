import { describe, it, expect } from 'vitest';
import { CompositeMeshNode, WorkerNode } from './department.oop';

describe('CompositeMeshNode (1-12-108 Mesh)', () => {
  it('computes 30% own + 70% subtree weighted rollup', () => {
    const dir = new CompositeMeshNode('DIR-01', 'Leasing Director', 'DOMAIN_CONTROLLER', 100);
    dir.addChild(new WorkerNode('SUP-01', 'Supervisor 1', 'WORKER_NODE', 80));
    dir.addChild(new WorkerNode('SUP-02', 'Supervisor 2', 'WORKER_NODE', 60));

    // childAvg = 70; 100*0.3 + 70*0.7 = 30 + 49 = 79
    expect(dir.getWeightedScore()).toBe(79);
    expect(dir.getSubtreeCount()).toBe(3);
  });
});
