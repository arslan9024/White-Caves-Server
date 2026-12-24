import { describe, expect, it } from 'vitest';
import {
  calculateCac,
  calculateRoas,
  computeAcquisitionMetrics,
  evaluateCampaignHealth,
  stripUaeVat,
} from './acquisitionMetrics.fp';

describe('acquisitionMetrics.fp (AEG-046)', () => {
  it('strips 5% UAE FTA VAT accurately when commission is VAT-inclusive', () => {
    expect(stripUaeVat(15750, true)).toBe(15000);
    expect(stripUaeVat(15000, false)).toBe(15000);
  });

  it('prevents division by zero when closedDeals or spend is 0', () => {
    expect(calculateCac(3000, 0)).toBeNull();
    expect(calculateRoas(15000, 0)).toBeNull();
  });

  it('computes campaign CAC, Gross ROAS, Net ROAS, and EBITDA contribution', () => {
    const result = computeAcquisitionMetrics({
      totalSpendAed: 3000,
      grossCommissionAed: 15750,
      includesVat: true,
      agentSplitRatio: 0.6,
      closedDealsCount: 3,
    });

    expect(result.exVatCommissionAed).toBe(15000);
    expect(result.netAgencyRetentionAed).toBe(6000);
    expect(result.cacAed).toBe(1000);
    expect(result.grossRoas).toBe(5);
    expect(result.netRoas).toBe(2);
    expect(result.marketingEbitdaContributionAed).toBe(3000);
    expect(result.health).toBe('HEALTHY');
  });

  it('flags campaigns burning cash with zero closed deals as CRITICAL', () => {
    const result = computeAcquisitionMetrics({
      totalSpendAed: 1800,
      grossCommissionAed: 0,
      includesVat: false,
      agentSplitRatio: 0.6,
      closedDealsCount: 0,
    });

    expect(result.cacAed).toBeNull();
    expect(result.grossRoas).toBe(0);
    expect(result.marketingEbitdaContributionAed).toBe(-1800);
    expect(result.health).toBe('CRITICAL');
  });

  it('evaluates NO_SPEND and WARNING thresholds', () => {
    expect(evaluateCampaignHealth(null, 0, 0)).toBe('NO_SPEND');
    expect(evaluateCampaignHealth(2.2, 1000, 1)).toBe('WARNING');
    expect(evaluateCampaignHealth(3.0, 1000, 1)).toBe('HEALTHY');
  });
});
