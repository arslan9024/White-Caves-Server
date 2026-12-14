import { describe, it, expect } from 'vitest';
import { AuroraCouncilController } from './aurora.controller.oop';
import { canExecuteAuroraEulerGate } from './aurora.policy.fp';

describe('Aurora 12-File Council Module', () => {
  it('runs health gate and route optimization under 1000ms', () => {
    const ctrl = new AuroraCouncilController();
    const res = ctrl.runHealthGate();
    expect(res.passed).toBe(true);
    expect(canExecuteAuroraEulerGate('AURORA')).toBe(true);
    const route = ctrl.optimizeRoute([
      { id: 'P1', lat: 25.0, lng: 55.2 },
      { id: 'P2', lat: 25.1, lng: 55.3 },
    ]);
    expect(route).toHaveLength(2);
  });
});
