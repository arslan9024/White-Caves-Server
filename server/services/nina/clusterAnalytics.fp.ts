export interface ClusterMetricRow {
  cluster: string;
  sent: number;
  replied: number;
  converted: number;
  replyRatePct: number;
  conversionRatePct: number;
}

export function computeClusterBreakdown(
  records: Array<{ cluster?: string; replied?: boolean; converted?: boolean }>,
): ClusterMetricRow[] {
  const map = new Map<string, { sent: number; replied: number; converted: number }>();
  for (const r of records) {
    const cluster = (r.cluster || 'Unknown').trim() || 'Unknown';
    const cur = map.get(cluster) ?? { sent: 0, replied: 0, converted: 0 };
    cur.sent += 1;
    if (r.replied) cur.replied += 1;
    if (r.converted) cur.converted += 1;
    map.set(cluster, cur);
  }
  return Array.from(map.entries()).map(([cluster, s]: any) => ({
    cluster,
    sent: s.sent,
    replied: s.replied,
    converted: s.converted,
    replyRatePct: s.sent > 0 ? Number(((s.replied / s.sent) * 100).toFixed(1)) : 0,
    conversionRatePct: s.sent > 0 ? Number(((s.converted / s.sent) * 100).toFixed(1)) : 0,
  }));
}
