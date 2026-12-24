export type CampaignHealthStatus = 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'NO_SPEND';

export interface AcquisitionInput {
  readonly totalSpendAed: number;
  readonly grossCommissionAed: number;
  readonly includesVat: boolean;
  readonly agentSplitRatio: number;
  readonly closedDealsCount: number;
}

export interface AcquisitionMetricsResult {
  readonly spendAed: number;
  readonly exVatCommissionAed: number;
  readonly netAgencyRetentionAed: number;
  readonly closedDeals: number;
  readonly cacAed: number | null;
  readonly grossRoas: number | null;
  readonly netRoas: number | null;
  readonly marketingEbitdaContributionAed: number;
  readonly health: CampaignHealthStatus;
}
