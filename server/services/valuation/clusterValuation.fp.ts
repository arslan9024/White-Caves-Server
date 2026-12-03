/**
 * clusterValuation.fp.ts — Pure FP DH2 Cluster Comp & Yield Engine (AEG-046)
 *
 * Calculates live average rent/sq.ft and sale price/sq.ft per DAMAC Hills 2
 * cluster from active/closed records for Linda AI responses and CRM valuation cards.
 */

export interface ClusterCompRecord {
  cluster: string;
  transactionType: 'RENT' | 'SALE';
  priceAed: number;
  areaSqFt: number;
  status: 'ACTIVE' | 'CLOSED';
}

export interface ClusterValuationSummary {
  cluster: string;
  avgRentPerSqFt: number;
  avgSalePerSqFt: number;
  grossYieldPct: number;
  rentSampleCount: number;
  saleSampleCount: number;
}

/**
 * Pure computation of cluster-level rent/sqft, sale/sqft, and gross yield %.
 */
export function computeClusterValuation(
  cluster: string,
  records: readonly ClusterCompRecord[],
): ClusterValuationSummary {
  const normalized = cluster.trim().toLowerCase();
  const matching = records.filter(
    (r: any) => r.cluster.trim().toLowerCase() === normalized && r.areaSqFt > 0 && r.priceAed > 0,
  );

  const rentRecords = matching.filter((r: any) => r.transactionType === 'RENT');
  const saleRecords = matching.filter((r: any) => r.transactionType === 'SALE');

  const avgRentPerSqFt = rentRecords.length
    ? Number(
        (
          rentRecords.reduce((sum: any, r: any) => sum + r.priceAed / r.areaSqFt, 0) /
          rentRecords.length
        ).toFixed(2),
      )
    : 0;

  const avgSalePerSqFt = saleRecords.length
    ? Number(
        (
          saleRecords.reduce((sum: any, r: any) => sum + r.priceAed / r.areaSqFt, 0) /
          saleRecords.length
        ).toFixed(2),
      )
    : 0;

  const grossYieldPct =
    avgRentPerSqFt > 0 && avgSalePerSqFt > 0
      ? Number(((avgRentPerSqFt / avgSalePerSqFt) * 100).toFixed(2))
      : 0;

  return {
    cluster,
    avgRentPerSqFt,
    avgSalePerSqFt,
    grossYieldPct,
    rentSampleCount: rentRecords.length,
    saleSampleCount: saleRecords.length,
  };
}
