const safeDiv = (num: number, den: number): number => (den <= 0 ? 0 : num / den);

export const calcLtv = (arpu: number, grossMarginDecimal: number, avgLifespanYears: number): number =>
  arpu * grossMarginDecimal * avgLifespanYears;

export const calcLtvCacRatio = (ltv: number, cac: number): number => safeDiv(ltv, cac);

export const calcCacPaybackMonths = (cac: number, arpu: number, grossMarginDecimal: number): number =>
  safeDiv(cac, (arpu * grossMarginDecimal) / 12);

export const calcArpu = (totalRevenue: number, activeClients: number): number =>
  safeDiv(totalRevenue, activeClients);

export const calcArr = (mrr: number): number => mrr * 12;

export const calcMrr = (activeManagementContracts: number, avgMonthlyFee: number): number =>
  activeManagementContracts * avgMonthlyFee;

export const calcNrrPct = (startingArr: number, expansionArr: number, churnedArr: number): number =>
  safeDiv(startingArr + expansionArr - churnedArr, startingArr) * 100;

export const calcGrrPct = (startingArr: number, churnedArr: number): number =>
  safeDiv(startingArr - churnedArr, startingArr) * 100;

export const calcContributionMarginAed = (
  grossCommission: number,
  agentSplit: number,
  portalCredits: number,
  dldAdminFees: number
): number => grossCommission - (agentSplit + portalCredits + dldAdminFees);

export const calcGrossMarginPct = (revenue: number, cogs: number): number =>
  safeDiv(revenue - cogs, revenue) * 100;

export const calcRuleOf40Pct = (yoyGrowthPct: number, ebitdaMarginPct: number): number =>
  yoyGrowthPct + ebitdaMarginPct;

export const calcMagicNumber = (netNewArr: number, priorQuarterSalesMktgSpend: number): number =>
  safeDiv(netNewArr * 4, priorQuarterSalesMktgSpend);

export const calcBurnMultiple = (netCashBurn: number, netNewArr: number): number =>
  safeDiv(netCashBurn, netNewArr);

export const calcTakeRatePct = (netRevenue: number, gtv: number): number =>
  safeDiv(netRevenue, gtv) * 100;

export const calcGtvAed = (closedPropertyValues: readonly number[]): number =>
  closedPropertyValues.reduce((sum, val) => sum + val, 0);

export const calcAovAed = (totalCommission: number, closedDealsCount: number): number =>
  safeDiv(totalCommission, closedDealsCount);

export const calcUnitEconomicsNetProfitPerDeal = (
  avgCommissionPerDeal: number,
  avgVariableCostPerDeal: number
): number => avgCommissionPerDeal - avgVariableCostPerDeal;

export const calcZeroBasedBudgetVariancePct = (actualSpend: number, approvedZeroBase: number): number =>
  safeDiv(actualSpend - approvedZeroBase, approvedZeroBase) * 100;

export const calcWorkingCapitalAed = (currentAssets: number, currentLiabilities: number): number =>
  currentAssets - currentLiabilities;

export const calcFreeCashFlowAed = (operatingCashFlow: number, capEx: number): number =>
  operatingCashFlow - capEx;
