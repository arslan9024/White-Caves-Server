import { describe, it, expect } from 'vitest';
import { metricsRouter } from './metrics.js';

describe('metrics — /api/metrics Prometheus Endpoint', () => {
  it('registers GET /metrics route', () => {
    const routes = metricsRouter.stack
      .filter((layer) => layer.route)
      .map((layer) => ({
        path: layer.route?.path,
        methods: Object.keys((layer.route as unknown as { methods: Record<string, boolean> }).methods),
      }));

    expect(routes).toContainEqual({ path: '/metrics', methods: ['get'] });
  });
});
