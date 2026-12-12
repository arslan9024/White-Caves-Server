import { describe, it, expect } from 'vitest';
import { computeDh2CmaAndYield, compareSecondaryVsOffPlanRoi } from './dh2CmaYield.fp.js';

describe('dh2CmaYield.fp', () => {
  it('computes gross/net rental yield and price per sqft for DH2 units', () => {
    const res = computeDh2CmaAndYield({
      purchasePriceAed: 1_500_000,
      annualRentAed: 110_000,
      buaSqft: 1_800,
      serviceChargePerSqftAed: 4.5,
      annualMaintenanceReserveAed: 2_000,
    });
    expect(res.annualServiceChargeAed).toBe(8_100);
    expect(res.netAnnualIncomeAed).toBe(99_900);
    expect(res.grossYieldPct).toBe(7.33);
    expect(res.netYieldPct).toBe(6.66);
    expect(res.pricePerSqftAed).toBe(833.33);
  });

  it('compares 5-year cumulative ROI between ready secondary and off-plan', () => {
    const res = compareSecondaryVsOffPlanRoi({
      secondaryPriceAed: 1_500_000,
      secondaryNetAnnualRentAed: 100_000,
      offPlanPriceAed: 1_600_000,
      offPlanProjectedNetRentAed: 115_000,
      offPlanHandoverYears: 2,
      horizonYears: 5,
    });
    expect(res.secondaryCumulativeCashflowAed).toBe(500_000);
    expect(res.offPlanCumulativeCashflowAed).toBe(345_000);
    expect(res.recommendedStrategy).toBe('SECONDARY_READY');
  });
});
