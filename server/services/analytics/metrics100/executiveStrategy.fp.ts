const safeDiv = (num: number, den: number): number => (den <= 0 ? 0 : num / den);

export const calcFirstPrinciplesCostFloorAed = (
  dldFixedFee: number,
  minimalComputeCost: number,
  complianceCost: number
): number => dldFixedFee + minimalComputeCost + complianceCost;

export const calcPareto8020ConcentrationPct = (
  top20PctListingsRevenue: number,
  totalRevenue: number
): number => safeDiv(top20PctListingsRevenue, totalRevenue) * 100;

export const calcOodaLoopCycleTimeMinutes = (
  observeMin: number,
  orientMin: number,
  decideMin: number,
  actMin: number
): number => observeMin + orientMin + decideMin + actMin;

export const calcSecondOrderNetImpactAed = (
  directGainAed: number,
  projected12MoDownstreamImpactAed: number
): number => directGainAed + projected12MoDownstreamImpactAed;

export const calcAsymmetricRiskRewardRatio = (
  expectedUpsideAed: number,
  maxDownsideAed: number
): number => safeDiv(expectedUpsideAed, maxDownsideAed);

export const calcAntifragileResilienceIndex = (
  leasingAndRenewalGrowthPct: number,
  marketSalesDropPct: number
): number => (marketSalesDropPct <= 0 ? 1 : leasingAndRenewalGrowthPct / marketSalesDropPct);

export const calcCapitalAllocationRoicPct = (nopat: number, investedCapital: number): number =>
  safeDiv(nopat, investedCapital) * 100;

export const calcOpportunityCostAed = (
  bestForegoneOptionReturnAed: number,
  chosenOptionReturnAed: number
): number => bestForegoneOptionReturnAed - chosenOptionReturnAed;

export const calcTamSamSomCapturePct = (
  whiteCavesGtvAed: number,
  somMarketValueAed: number
): number => safeDiv(whiteCavesGtvAed, somMarketValueAed) * 100;

export const calcMoatWideningCapExRatioPct = (
  proprietaryAiTechCapEx: number,
  totalCapEx: number
): number => safeDiv(proprietaryAiTechCapEx, totalCapEx) * 100;

export const calcSopScalabilityIndex = (outputGrowthPct: number, newNodesAdded: number): number =>
  safeDiv(outputGrowthPct, newNodesAdded);

export const calcCompoundingGrowthProjection = (
  currentValue: number,
  dailyRateDecimal: number,
  days: number
): number => currentValue * Math.pow(1 + dailyRateDecimal, days);

export const calcSkinInTheGameAlignmentPct = (
  collectedCashCommissionCompAed: number,
  totalCompAed: number
): number => safeDiv(collectedCashCommissionCompAed, totalCompAed) * 100;

export const calcNorthStarMetricVelocityPct = (
  currentWeekNorthStar: number,
  priorWeekNorthStar: number
): number => safeDiv(currentWeekNorthStar - priorWeekNorthStar, priorWeekNorthStar) * 100;

export const calcEnterpriseExitValuationAed = (
  ebitdaAed: number,
  ebitdaMultiple: number,
  arrAed: number,
  arrMultiple: number
): number => Math.max(ebitdaAed * ebitdaMultiple, arrAed * arrMultiple);
