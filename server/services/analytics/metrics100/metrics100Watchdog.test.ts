import { describe, it, expect } from 'vitest';
import {
  resolveFloorId,
  evaluateBenchmarkStatus,
  evaluateMetrics100Watchdog,
} from './metrics100Watchdog.fp.js';
import type { ComputedMetricItem } from './metrics100Orchestrator.service.js';

describe('metrics100Watchdog.fp', () => {
  it('resolves floorOwner to canonical DEPT-XX floorId', () => {
    expect(resolveFloorId('Floor 02 · Finance')).toBe('DEPT-02');
    expect(resolveFloorId('Floor 10 · AI/Tech')).toBe('DEPT-10');
  });

  it('evaluates >= and <= benchmark targets accurately', () => {
    expect(evaluateBenchmarkStatus(45, '>= 40')).toBe('OK');
    expect(evaluateBenchmarkStatus(35, '>= 40')).toBe('WARNING');
    expect(evaluateBenchmarkStatus(20, '>= 40')).toBe('CRITICAL');
    expect(evaluateBenchmarkStatus(10, '<= 12')).toBe('OK');
    expect(evaluateBenchmarkStatus(13, '<= 12')).toBe('WARNING');
    expect(evaluateBenchmarkStatus(20, '<= 12')).toBe('CRITICAL');
  });

  it('generates WatchdogAlert payloads for computed metrics', () => {
    const sample: ComputedMetricItem[] = [
      {
        code: 'M011',
        name: 'Rule of 40',
        category: 'UNIT_ECONOMICS',
        floorOwner: 'Floor 01 · MD',
        formulaText: 'yoyGrowthPct + ebitdaMarginPct',
        benchmarkTarget: '>= 40',
        unit: '%',
        value: 52,
        source: 'BENCHMARK_MODEL',
      },
    ];
    const alerts = evaluateMetrics100Watchdog(sample);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe('OK');
    expect(alerts[0].floorId).toBe('DEPT-01');
  });
});
