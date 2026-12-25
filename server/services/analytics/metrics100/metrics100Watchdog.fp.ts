import type { ComputedMetricItem } from './metrics100Orchestrator.service.js';

export type WatchdogSeverity = 'CRITICAL' | 'WARNING' | 'OK';

export interface WatchdogAlert {
  readonly metricCode: string;
  readonly metricName: string;
  readonly floorId: string;
  readonly floorOwner: string;
  readonly severity: WatchdogSeverity;
  readonly value: number;
  readonly benchmarkTarget: string;
  readonly message: string;
}

const FLOOR_ID_MAP: Record<string, string> = {
  'Floor 01': 'DEPT-01',
  'Floor 02': 'DEPT-02',
  'Floor 03': 'DEPT-03',
  'Floor 04': 'DEPT-04',
  'Floor 05': 'DEPT-05',
  'Floor 06': 'DEPT-06',
  'Floor 07': 'DEPT-07',
  'Floor 08': 'DEPT-08',
  'Floor 09': 'DEPT-09',
  'Floor 10': 'DEPT-10',
};

export const resolveFloorId = (floorOwner: string): string => {
  const prefix = floorOwner.split('·')[0]?.trim() ?? '';
  return FLOOR_ID_MAP[prefix] ?? 'DEPT-01';
};

export const evaluateBenchmarkStatus = (value: number, benchmarkTarget: string): WatchdogSeverity => {
  const cleaned = benchmarkTarget.replace(/,/g, '').trim();
  const numMatch = cleaned.match(/-?\d+(\.\d+)?/);
  if (!numMatch) return 'OK';
  const target = Number(numMatch[0]);

  if (cleaned.startsWith('>=')) {
    if (value >= target) return 'OK';
    return value >= target * 0.8 ? 'WARNING' : 'CRITICAL';
  }
  if (cleaned.startsWith('<=')) {
    if (value <= target) return 'OK';
    return value <= target * 1.2 ? 'WARNING' : 'CRITICAL';
  }
  return value === target ? 'OK' : 'WARNING';
};

export const evaluateMetrics100Watchdog = (
  metrics: readonly ComputedMetricItem[]
): readonly WatchdogAlert[] =>
  metrics.map((m) => {
    const severity = evaluateBenchmarkStatus(m.value, m.benchmarkTarget);
    const floorId = resolveFloorId(m.floorOwner);
    return {
      metricCode: m.code,
      metricName: m.name,
      floorId,
      floorOwner: m.floorOwner,
      severity,
      value: m.value,
      benchmarkTarget: m.benchmarkTarget,
      message:
        severity === 'OK'
          ? `${m.code} (${m.name}) within target (${m.benchmarkTarget})`
          : `${m.code} (${m.name}) breached target ${m.benchmarkTarget} (actual: ${m.value})`,
    };
  });
