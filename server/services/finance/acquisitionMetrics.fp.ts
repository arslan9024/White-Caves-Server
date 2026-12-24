import {
  ROAS_HEALTH_THRESHOLDS,
  UAE_VAT_MULTIPLIER,
} from './acquisitionMetrics.constants';
import type {
  AcquisitionInput,
  AcquisitionMetricsResult,
  CampaignHealthStatus,
} from './acquisitionMetrics.types';

export type {
  AcquisitionInput,
  AcquisitionMetricsResult,
  CampaignHealthStatus,
} from './acquisitionMetrics.types';

const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const stripUaeVat = (amountAed: number, includesVat: boolean): number =>
  includesVat ? round2(amountAed / UAE_VAT_MULTIPLIER) : round2(amountAed);

export const calculateCac = (
  totalSpendAed: number,
  closedDealsCount: number
): number | null => {
  if (closedDealsCount <= 0) return null;
  return round2(Math.max(0, totalSpendAed) / closedDealsCount);
};

export const calculateRoas = (
  revenueAed: number,
  totalSpendAed: number
): number | null => {
  if (totalSpendAed <= 0) return null;
  return round2(Math.max(0, revenueAed) / totalSpendAed);
};

export const evaluateCampaignHealth = (
  grossRoas: number | null,
  spendAed: number,
  closedDeals: number
): CampaignHealthStatus => {
  if (spendAed <= 0) return 'NO_SPEND';
  if (
    closedDeals === 0 ||
    grossRoas === null ||
    grossRoas < ROAS_HEALTH_THRESHOLDS.WARNING
  ) {
    return 'CRITICAL';
  }
  if (grossRoas < ROAS_HEALTH_THRESHOLDS.HEALTHY) return 'WARNING';
  return 'HEALTHY';
};

export const computeAcquisitionMetrics = (
  input: AcquisitionInput
): AcquisitionMetricsResult => {
  const spendAed = round2(Math.max(0, input.totalSpendAed));
  const exVatCommissionAed = stripUaeVat(
    Math.max(0, input.grossCommissionAed),
    input.includesVat
  );
  const clampedSplit = Math.min(1, Math.max(0, input.agentSplitRatio));
  const netAgencyRetentionAed = round2(exVatCommissionAed * (1 - clampedSplit));

  const cacAed = calculateCac(spendAed, input.closedDealsCount);
  const grossRoas = calculateRoas(exVatCommissionAed, spendAed);
  const netRoas = calculateRoas(netAgencyRetentionAed, spendAed);
  const marketingEbitdaContributionAed = round2(netAgencyRetentionAed - spendAed);
  const health = evaluateCampaignHealth(grossRoas, spendAed, input.closedDealsCount);

  return {
    spendAed,
    exVatCommissionAed,
    netAgencyRetentionAed,
    closedDeals: input.closedDealsCount,
    cacAed,
    grossRoas,
    netRoas,
    marketingEbitdaContributionAed,
    health,
  };
};
