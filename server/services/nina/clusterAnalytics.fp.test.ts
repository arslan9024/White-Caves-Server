import { describe, it, expect } from 'vitest';
import { computeClusterBreakdown } from './clusterAnalytics.fp.js';

describe('clusterAnalytics.fp — Per-Cluster Conversion & Reply-Rate Breakdown', () => {
  it('computes sent, replied, converted, and rates per cluster', () => {
    const res = computeClusterBreakdown([
      { cluster: 'Pacifica', replied: true, converted: true },
      { cluster: 'Pacifica', replied: false, converted: false },
      { cluster: 'Vardon', replied: true, converted: false },
    ]);
    expect(res).toEqual([
      { cluster: 'Pacifica', sent: 2, replied: 1, converted: 1, replyRatePct: 50, conversionRatePct: 50 },
      { cluster: 'Vardon', sent: 1, replied: 1, converted: 0, replyRatePct: 100, conversionRatePct: 0 },
    ]);
  });
});
