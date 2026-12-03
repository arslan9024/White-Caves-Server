export function computePercentile(sortedValues: number[], percentile: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((percentile / 100) * sortedValues.length) - 1));
  return sortedValues[idx];
}

export class RouteLatencyTracker {
  private readonly samples = new Map<string, number[]>();

  record(route: string, durationMs: number): void {
    const arr = this.samples.get(route) ?? [];
    arr.push(durationMs);
    if (arr.length > 500) arr.shift();
    this.samples.set(route, arr);
  }

  getStats(route: string): { count: number; p95Ms: number; p99Ms: number } {
    const sorted = [...(this.samples.get(route) ?? [])].sort((a: any, b: any) => a - b);
    return {
      count: sorted.length,
      p95Ms: computePercentile(sorted, 95),
      p99Ms: computePercentile(sorted, 99),
    };
  }
}
