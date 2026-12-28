import { describe, expect, it } from 'vitest';
import { LifecycleGraphService } from './lifecycleGraph.service.js';
import { seedWhiteCavesLifecycleTopology } from './whiteCavesLifecycleTopology.fp.js';

describe('whiteCavesLifecycleTopology.fp', () => {
  it('seeds MD-01 -> AI-ZOE-COO -> 12 Depts -> Linda -> Fleet -> Pairing and cascades holds', () => {
    const graph = new LifecycleGraphService();
    const seedRes = seedWhiteCavesLifecycleTopology(graph);
    expect(seedRes.ok).toBe(true);
    expect(seedRes.data?.seededCount).toBe(17);

    const fleetPause = graph.transitionNode('LINDA-FLEET', 'PAUSED_BLOCKED');
    expect(fleetPause.ok).toBe(true);
    expect(fleetPause.data?.pausedChildIds).toEqual(['LINDA-PAIRING']);
    expect(graph.getNode('LINDA-PAIRING')?.stage).toBe('PAUSED_BLOCKED');
  });
});
