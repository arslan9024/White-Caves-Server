import { describe, it, expect } from 'vitest';
import {
  buildWhiteCavesSharedGraph,
  TWELVE_SHARED_DEPARTMENTS,
  createQueue,
  enqueueAction,
  dequeueNextAction,
  getMdEscalationItems,
  seedStandardWorkflowQueues,
} from '../../shared/domain';

describe('White Caves Shared-Node Object Tree (DAG)', () => {
  const graph = buildWhiteCavesSharedGraph();
  const byId = new Map(graph.map(node => [node.i, node]));

  it('verifies exact node levels (L0..L5) and root command', () => {
    const root = byId.get('WHITE_CAVES');
    expect(root).toBeDefined();
    expect(root?.l).toBe(0);
    expect(root?.c).toEqual(['THE_HUB', 'AICC_SANCTUM']);

    expect(byId.get('THE_HUB')?.l).toBe(1);
    expect(byId.get('AICC_SANCTUM')?.l).toBe(1);
    expect(byId.get('CORPORATE_SHELL')?.l).toBe(2);
    expect(byId.get('DEPARTMENTS_HUB')?.l).toBe(3);

    for (const dept of TWELVE_SHARED_DEPARTMENTS) {
      const deptNode = byId.get(dept.id);
      expect(deptNode).toBeDefined();
      expect(deptNode?.l).toBe(4);
      expect(deptNode?.s).toBe(true);
    }

    expect(byId.get('LEAF_HUMAN_STAFF')?.l).toBe(5);
    expect(byId.get('LEAF_AI_STAFF')?.l).toBe(5);
    expect(byId.get('LEAF_OPERATIONAL_OBJECTS')?.l).toBe(5);
  });

  it('verifies shared diamond edges between THE_HUB and AICC_SANCTUM', () => {
    const shell = byId.get('CORPORATE_SHELL');
    expect(shell).toBeDefined();
    expect(shell?.s).toBe(true);
    expect(shell?.p).toEqual(['THE_HUB', 'AICC_SANCTUM']);
    expect(byId.get('THE_HUB')?.c).toContain('CORPORATE_SHELL');
    expect(byId.get('AICC_SANCTUM')?.c).toContain('CORPORATE_SHELL');
  });

  it('verifies Floor 13 exclusivity for the Managing Director under THE_HUB', () => {
    const floor13 = byId.get('FLOOR_13_MD_OFFICE');
    expect(floor13).toBeDefined();
    expect(floor13?.l).toBe(2);
    expect(floor13?.s).toBe(false);
    expect(floor13?.p).toEqual(['THE_HUB']);
    expect(byId.get('AICC_SANCTUM')?.c).not.toContain('FLOOR_13_MD_OFFICE');
  });
});

describe('White Caves Pure-FP FIFO Action Queues', () => {
  it('enforces immutable FIFO enqueue and dequeue ordering', () => {
    const q0 = createQueue<{ step: string }>('LEAD_INTAKE_QUEUE');
    const q1 = enqueueAction(q0, {
      actionId: 'A1',
      actionName: 'first()',
      targetTreeNodeId: 'LEAF_OPERATIONAL_OBJECTS',
      authority: 'ZOE_AICC_SANCTUM',
      requiresMdSignOff: false,
      enqueuedAt: '2026-12-15T10:00:00Z',
      payload: { step: '1' },
    });
    const q2 = enqueueAction(q1, {
      actionId: 'A2',
      actionName: 'second()',
      targetTreeNodeId: 'FLOOR_13_MD_OFFICE',
      authority: 'MD_FLOOR_13_APPROVAL',
      requiresMdSignOff: true,
      enqueuedAt: '2026-12-15T10:01:00Z',
      payload: { step: '2' },
    });

    expect(q0.items).toHaveLength(0);
    expect(q1.items).toHaveLength(1);
    expect(q2.items).toHaveLength(2);

    const { nextAction: first, remainingQueue: afterFirst } = dequeueNextAction(q2);
    expect(first?.actionId).toBe('A1');
    expect(first?.sequenceStep).toBe(1);
    expect(afterFirst.completedCount).toBe(1);
    expect(afterFirst.items).toHaveLength(1);

    const { nextAction: second, remainingQueue: afterSecond } = dequeueNextAction(afterFirst);
    expect(second?.actionId).toBe('A2');
    expect(second?.sequenceStep).toBe(2);
    expect(afterSecond.completedCount).toBe(2);
    expect(afterSecond.items).toHaveLength(0);
  });

  it('filters MD escalation items across seeded workflow queues', () => {
    const seeded = seedStandardWorkflowQueues('2026-12-15T10:00:00Z');
    const escalations = getMdEscalationItems(Object.values(seeded));
    expect(escalations.length).toBeGreaterThan(0);
    expect(
      escalations.every(
        item => item.requiresMdSignOff || item.authority === 'MD_FLOOR_13_APPROVAL',
      ),
    ).toBe(true);
  });
});
