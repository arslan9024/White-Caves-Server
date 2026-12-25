const safeDiv = (num: number, den: number): number => (den <= 0 ? 0 : num / den);

export const calcSalesVelocityAedPerDay = (
  opportunities: number,
  avgDealValue: number,
  winRateDecimal: number,
  avgCycleDays: number
): number => safeDiv(opportunities * avgDealValue * winRateDecimal, avgCycleDays);

export const calcWinRatePct = (signedContracts: number, completedViewings: number): number =>
  safeDiv(signedContracts, completedViewings) * 100;

export const calcSalesCycleLengthDays = (totalDaysToClose: number, closedDeals: number): number =>
  safeDiv(totalDaysToClose, closedDeals);

export const calcPipelineCoverageRatio = (
  openPipelineValue: number,
  monthlyRevenueTarget: number
): number => safeDiv(openPipelineValue, monthlyRevenueTarget);

export const calcMeddicCompletenessPct = (completedMeddicFields: number): number =>
  (completedMeddicFields / 6) * 100;

export const calcSpinDiscoveryRatioPct = (
  implicationAndNeedQuestions: number,
  totalCallQuestions: number
): number => safeDiv(implicationAndNeedQuestions, totalCallQuestions) * 100;

export const calcLandAndExpandMultiplier = (
  totalClientRevenue24Mo: number,
  initialLeaseCommission: number
): number => safeDiv(totalClientRevenue24Mo, initialLeaseCommission);

export const calcCrossSellUpsellAttachRatePct = (
  dealsWithMgmtOrSnaggingAddon: number,
  primaryDeals: number
): number => safeDiv(dealsWithMgmtOrSnaggingAddon, primaryDeals) * 100;

export const calcDealSlippageRatePct = (
  slippedDealsToNextMonth: number,
  forecastedMonthDeals: number
): number => safeDiv(slippedDealsToNextMonth, forecastedMonthDeals) * 100;

export const calcAcvAed = (totalAnnualContractValue: number, totalActiveContracts: number): number =>
  safeDiv(totalAnnualContractValue, totalActiveContracts);

export const calcSdrAiQualificationYieldPct = (
  aiQualifiedViewings: number,
  rawInboundMessages: number
): number => safeDiv(aiQualifiedViewings, rawInboundMessages) * 100;

export const calcAeClosingEfficiencyAedPerViewing = (
  totalClosedCommission: number,
  completedViewings: number
): number => safeDiv(totalClosedCommission, completedViewings);

export const calcChurnRatePct = (lostLandlords: number, startingLandlords: number): number =>
  safeDiv(lostLandlords, startingLandlords) * 100;

export const calcLogoRetentionPct = (churnRatePct: number): number => 100 - churnRatePct;

export const calcSlaComplianceRatePct = (slaMetEvents: number, totalSlaEvents: number): number =>
  safeDiv(slaMetEvents, totalSlaEvents) * 100;
