const safeDiv = (num: number, den: number): number => (den <= 0 ? 0 : num / den);

export const calcPlgAssistedRevenuePct = (calculatorOriginatedRevenue: number, totalRevenue: number): number =>
  safeDiv(calculatorOriginatedRevenue, totalRevenue) * 100;

export const calcCroConversionRatePct = (whatsappLeads: number, totalVisitors: number): number =>
  safeDiv(whatsappLeads, totalVisitors) * 100;

export const calcCtrPct = (clicks: number, impressions: number): number =>
  safeDiv(clicks, impressions) * 100;

export const calcCplAed = (adSpend: number, totalLeads: number): number =>
  safeDiv(adSpend, totalLeads);

export const calcSqlQualificationRatePct = (sqlCount: number, totalLeads: number): number =>
  safeDiv(sqlCount, totalLeads) * 100;

export const calcMqlToSqlVelocityPct = (sqlCount: number, mqlCount: number): number =>
  safeDiv(sqlCount, mqlCount) * 100;

export const calcPqlConversionRatePct = (closedPqlDeals: number, pqlCount: number): number =>
  safeDiv(closedPqlDeals, pqlCount) * 100;

export const calcSpeedToLeadSeconds = (totalFirstReplySeconds: number, responsesCount: number): number =>
  safeDiv(totalFirstReplySeconds, responsesCount);

export const calcOmnichannelAttributionWeight = (
  firstTouch: number,
  leadCapture: number,
  lastTouch: number
): number => firstTouch * 0.4 + leadCapture * 0.4 + lastTouch * 0.2;

export const calcMer = (totalCompanyRevenue: number, totalAdSpend: number): number =>
  safeDiv(totalCompanyRevenue, totalAdSpend);

export const calcBlendedCacAed = (
  paidAdSpend: number,
  organicContentCost: number,
  totalNewClients: number
): number => safeDiv(paidAdSpend + organicContentCost, totalNewClients);

export const calcKFactor = (invitesSentPerClient: number, referralConversionRateDecimal: number): number =>
  invitesSentPerClient * referralConversionRateDecimal;

export const calcAarrrFunnelHealth = (
  acq: number,
  act: number,
  ret: number,
  ref: number,
  rev: number
): number => acq * act * ret * ref * rev;

export const calcTofuMofuBofuRatio = (tofuViews: number, bofuLeads: number): number =>
  safeDiv(tofuViews, bofuLeads);

export const calcRetargetingRoas = (
  retargetingAttributedCommission: number,
  retargetingSpend: number
): number => safeDiv(retargetingAttributedCommission, retargetingSpend);

export const calcAbTestLiftPct = (variantCr: number, controlCr: number): number =>
  safeDiv(variantCr - controlCr, controlCr) * 100;

export const calcLeadVelocityRatePct = (thisMonthSql: number, lastMonthSql: number): number =>
  safeDiv(thisMonthSql - lastMonthSql, lastMonthSql) * 100;

export const calcIntentScore = (reraCheck: number, roiCalc: number, viewingClick: number): number =>
  reraCheck * 30 + roiCalc * 30 + viewingClick * 40;

export const calcProgrammaticSeoIndexPct = (
  indexedRankingPages: number,
  totalClusterPages: number
): number => safeDiv(indexedRankingPages, totalClusterPages) * 100;

export const calcLeadClawbackRecoveryRatePct = (
  reengagedClosedLeads: number,
  clawedBackLeads: number
): number => safeDiv(reengagedClosedLeads, clawedBackLeads) * 100;
