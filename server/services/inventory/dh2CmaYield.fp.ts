/**
 * Pure FP Comparative Market Analysis (CMA), Net Rental Yield,
 * and Off-Plan vs. Secondary ROI Comparison Engine (Points 28 & 34).
 */

export interface CmaYieldInput {
  purchasePriceAed: number;
  annualRentAed: number;
  buaSqft: number;
  serviceChargePerSqftAed?: number;
  annualMaintenanceReserveAed?: number;
}

export interface CmaYieldResult {
  grossYieldPct: number;
  netYieldPct: number;
  annualServiceChargeAed: number;
  netAnnualIncomeAed: number;
  pricePerSqftAed: number;
  rentPerSqftAed: number;
}

export function computeDh2CmaAndYield(input: CmaYieldInput): CmaYieldResult {
  const price = Math.max(1, input.purchasePriceAed);
  const sqft = Math.max(1, input.buaSqft);
  const annualRent = Math.max(0, input.annualRentAed);
  const serviceChargePerSqft = Math.max(0, input.serviceChargePerSqftAed ?? 4.5);
  const maintenance = Math.max(0, input.annualMaintenanceReserveAed ?? 0);

  const annualServiceChargeAed = Math.round(sqft * serviceChargePerSqft);
  const netAnnualIncomeAed = Math.max(0, annualRent - annualServiceChargeAed - maintenance);

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    grossYieldPct: round2((annualRent / price) * 100),
    netYieldPct: round2((netAnnualIncomeAed / price) * 100),
    annualServiceChargeAed,
    netAnnualIncomeAed,
    pricePerSqftAed: round2(price / sqft),
    rentPerSqftAed: round2(annualRent / sqft),
  };
}

export interface RoiComparisonInput {
  secondaryPriceAed: number;
  secondaryNetAnnualRentAed: number;
  offPlanPriceAed: number;
  offPlanProjectedNetRentAed: number;
  offPlanHandoverYears: number;
  horizonYears?: number;
}

export interface RoiComparisonResult {
  horizonYears: number;
  secondaryCumulativeCashflowAed: number;
  offPlanCumulativeCashflowAed: number;
  secondaryRoiPct: number;
  offPlanRoiPct: number;
  recommendedStrategy: 'SECONDARY_READY' | 'OFF_PLAN';
}

export function compareSecondaryVsOffPlanRoi(input: RoiComparisonInput): RoiComparisonResult {
  const horizonYears = Math.max(1, input.horizonYears ?? 5);
  const handoverYears = Math.min(horizonYears, Math.max(0, input.offPlanHandoverYears));
  const offPlanRentingYears = Math.max(0, horizonYears - handoverYears);

  const secondaryCumulativeCashflowAed = Math.round(
    input.secondaryNetAnnualRentAed * horizonYears
  );
  const offPlanCumulativeCashflowAed = Math.round(
    input.offPlanProjectedNetRentAed * offPlanRentingYears
  );

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const secondaryRoiPct = round2(
    (secondaryCumulativeCashflowAed / Math.max(1, input.secondaryPriceAed)) * 100
  );
  const offPlanRoiPct = round2(
    (offPlanCumulativeCashflowAed / Math.max(1, input.offPlanPriceAed)) * 100
  );

  return {
    horizonYears,
    secondaryCumulativeCashflowAed,
    offPlanCumulativeCashflowAed,
    secondaryRoiPct,
    offPlanRoiPct,
    recommendedStrategy: secondaryRoiPct >= offPlanRoiPct ? 'SECONDARY_READY' : 'OFF_PLAN',
  };
}
