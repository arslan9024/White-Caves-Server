const safeDiv = (num: number, den: number): number => (den <= 0 ? 0 : num / den);

export const calcUspWinLiftPct = (uspPitchWinRate: number, genericPitchWinRate: number): number =>
  safeDiv(uspPitchWinRate - genericPitchWinRate, genericPitchWinRate) * 100;

export const calcEconomicMoatScore = (
  dataMoatScore: number,
  switchingCostScore: number,
  networkDensityScore: number
): number => 0.4 * dataMoatScore + 0.35 * switchingCostScore + 0.25 * networkDensityScore;

export const calcNetworkEffectIndex = (verifiedLandlords: number, verifiedActiveTenants: number): number =>
  verifiedLandlords * verifiedActiveTenants;

export const calcDataMoatCoveragePct = (verifiedDewaOwnerUnits: number, totalCommunityUnits: number): number =>
  safeDiv(verifiedDewaOwnerUnits, totalCommunityUnits) * 100;

export const calcSwitchingCostIndex = (managedUnitsPerOwner: number, activePdcCheques: number): number =>
  managedUnitsPerOwner * 20 + activePdcCheques * 5;

export const calcFlywheelVelocityScore = (
  exclusiveListingsGrowthPct: number,
  portalRankMultiplier: number,
  closeRateDecimal: number
): number => exclusiveListingsGrowthPct * portalRankMultiplier * closeRateDecimal;

export const calcUnfairAdvantageCostDeltaPct = (
  traditionalBrokerageCostPerDeal: number,
  aegisCostPerDeal: number
): number =>
  safeDiv(traditionalBrokerageCostPerDeal - aegisCostPerDeal, traditionalBrokerageCostPerDeal) * 100;

export const calcCategoryDesignShareOfVoicePct = (
  whiteCavesAiOsMentions: number,
  totalSectorMentions: number
): number => safeDiv(whiteCavesAiOsMentions, totalSectorMentions) * 100;

export const calcBlueOceanMarginSpreadPct = (
  whiteCavesNetMarginPct: number,
  dubaiBrokerageAvgMarginPct: number
): number => whiteCavesNetMarginPct - dubaiBrokerageAvgMarginPct;

export const calcValuePropPainReliefRatio = (
  vacantDaysWhiteCaves: number,
  vacantDaysMarketAvg: number
): number => safeDiv(vacantDaysWhiteCaves, vacantDaysMarketAvg);

export const calcPmfSeanEllisScorePct = (veryDisappointedCount: number, surveyResponses: number): number =>
  safeDiv(veryDisappointedCount, surveyResponses) * 100;

export const calcAsymmetricLeverageRatio = (
  aiAutomatedOutputValueAed: number,
  humanPayrollAed: number
): number => safeDiv(aiAutomatedOutputValueAed, humanPayrollAed);

export const calcWedgeToCoreConversionPct = (
  convertedExclusiveLandlords: number,
  freeReraValuationUsers: number
): number => safeDiv(convertedExclusiveLandlords, freeReraValuationUsers) * 100;

export const calcBrandEquityFeePremiumPct = (
  achievedFeePct: number,
  marketStandardFeePct: number
): number => safeDiv(achievedFeePct - marketStandardFeePct, marketStandardFeePct) * 100;

export const calcZeroPartyDataCaptureRatePct = (
  calculatorInputsSubmitted: number,
  portalSessions: number
): number => safeDiv(calculatorInputsSubmitted, portalSessions) * 100;
