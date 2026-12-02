import { describe, it, expect } from 'vitest';
import { healthProbesRouter } from './healthProbes.js';

describe('healthProbes — /healthz & /readyz', () => {
  it('registers /healthz and /readyz GET routes', () => {
    const routes = healthProbesRouter.stack
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route?.path,
        methods: Object.keys((layer.route as unknown as { methods: Record<string, boolean> }).methods),
      }));

    expect(routes).toContainEqual({ path: '/healthz', methods: ['get'] });
    expect(routes).toContainEqual({ path: '/readyz', methods: ['get'] });
  });
});
