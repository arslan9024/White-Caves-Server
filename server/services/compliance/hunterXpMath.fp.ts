/**
 * AEGIS V6.0 — Hunter Commission, Target & Leaderboard XP Engine (AEG-047 Extension)
 * Agreement: 70% Hunter Split / 30% White Caves House Split
 * Targets: 10,000 AED/month minimum | 120,000 AED/year (12 x 10K)
 * Pure FP math (AEG-046), < 350 lines (AEG-042).
 */

export type HunterPromotionRank =
  | 'HUNTER_SCOUT'
  | 'SENIOR_HUNTER'
  | 'CERTIFIED_AGENT_PROMOTED'
  | 'ELITE_PARTNER_CAPTAIN';

export interface PromotionTier {
  readonly level: number;
  readonly rank: HunterPromotionRank;
  readonly subdomain: string;
  readonly minXP: number;
  readonly minCumulativeGrossAED: number;
  readonly dailyUnlockQuota: number;
  readonly perks: readonly string[];
}

export const HUNTER_COMPENSATION_CONFIG = {
  hunterCommissionShare: 0.7,
  houseCommissionShare: 0.3,
  targets: {
    monthlyGrossCommissionAED: 10000,
    annualGrossCommissionAED: 120000,
    monthlyHunterNetTargetAED: 7000,
  },
  xpWeights: {
    exactFourKeyVerification: 15,
    mistakePenalty: -10,
    dealClosureBaseXP: 250,
    xpPer100AEDGrossCommission: 10,
    monthlyTargetHitBonusXP: 500,
    streakMultiplier3Months: 1.25,
  },
} as const;

export const PROMOTION_LADDER: readonly PromotionTier[] = [
  {
    level: 1,
    rank: 'HUNTER_SCOUT',
    subdomain: 'whitecaves.com',
    minXP: 0,
    minCumulativeGrossAED: 0,
    dailyUnlockQuota: 5,
    perks: [
      '4-key DEWA/Unit unlock',
      '70% commission split',
      'Public leaderboard entry',
    ],
  },
  {
    level: 2,
    rank: 'SENIOR_HUNTER',
    subdomain: 'whitecaves.com',
    minXP: 1500,
    minCumulativeGrossAED: 10000,
    dailyUnlockQuota: 20,
    perks: [
      'Secondary owner contact unlock',
      'Direct Hunter WhatsApp SIM bridge',
      'Priority DAMAC Hills 2 cluster leads',
    ],
  },
  {
    level: 3,
    rank: 'CERTIFIED_AGENT_PROMOTED',
    subdomain: 'whitecaves.com',
    minXP: 5000,
    minCumulativeGrossAED: 30000,
    dailyUnlockQuota: 50,
    perks: [
      'Full whitecaves.com CRM access',
      'RERA broker card sponsorship eligibility',
      'Linda/Nina AI lead routing',
    ],
  },
  {
    level: 4,
    rank: 'ELITE_PARTNER_CAPTAIN',
    subdomain: 'whitecaves.com',
    minXP: 18000,
    minCumulativeGrossAED: 120000,
    dailyUnlockQuota: 100,
    perks: [
      'Sub-team Hunter squad override',
      'Floor 6 Sales/Leasing Captain badge',
      'Annual 120K Club Trophy',
    ],
  },
] as const;

export interface DealAndTargetXPInput {
  grossCommissionAED: number;
  verifiedCount: number;
  mistakeCount: number;
  consecutiveTargetMonths?: number;
}

export interface DealAndTargetXPResult {
  split: {
    hunterNetAED: number;
    houseNetAED: number;
    hunterPct: number;
    housePct: number;
  };
  targets: {
    monthlyTargetAED: number;
    annualTargetAED: number;
    monthlyProgressPct: number;
    annualProgressPct: number;
    hitMonthlyTarget: boolean;
  };
  leaderboard: {
    totalXP: number;
    commissionXP: number;
    complianceXP: number;
    targetBonusXP: number;
    multiplier: number;
    rank: HunterPromotionRank;
    subdomainAccess: string;
    dailyUnlockQuota: number;
  };
}

export function calculateDealAndTargetXP({
  grossCommissionAED,
  verifiedCount,
  mistakeCount,
  consecutiveTargetMonths = 0,
}: DealAndTargetXPInput): DealAndTargetXPResult {
  const cfg = HUNTER_COMPENSATION_CONFIG;
  const hunterNetAED = Number(
    (grossCommissionAED * cfg.hunterCommissionShare).toFixed(2)
  );
  const houseNetAED = Number(
    (grossCommissionAED * cfg.houseCommissionShare).toFixed(2)
  );

  const monthlyProgressPct = Math.min(
    999,
    Number(
      ((grossCommissionAED / cfg.targets.monthlyGrossCommissionAED) * 100).toFixed(1)
    )
  );
  const annualProgressPct = Math.min(
    999,
    Number(
      ((grossCommissionAED / cfg.targets.annualGrossCommissionAED) * 100).toFixed(1)
    )
  );

  const hitMonthlyTarget =
    grossCommissionAED >= cfg.targets.monthlyGrossCommissionAED;
  const commissionXP =
    Math.floor(grossCommissionAED / 100) *
    cfg.xpWeights.xpPer100AEDGrossCommission;
  const complianceXP =
    verifiedCount * cfg.xpWeights.exactFourKeyVerification +
    mistakeCount * cfg.xpWeights.mistakePenalty;
  const targetBonusXP = hitMonthlyTarget
    ? cfg.xpWeights.monthlyTargetHitBonusXP
    : 0;

  const rawXP = Math.max(0, commissionXP + complianceXP + targetBonusXP);
  const multiplier =
    consecutiveTargetMonths >= 3 ? cfg.xpWeights.streakMultiplier3Months : 1;
  const totalXP = Math.round(rawXP * multiplier);

  const currentRank =
    [...PROMOTION_LADDER]
      .reverse()
      .find(
        (t) => totalXP >= t.minXP && grossCommissionAED >= t.minCumulativeGrossAED
      ) ?? PROMOTION_LADDER[0];

  return {
    split: { hunterNetAED, houseNetAED, hunterPct: 70, housePct: 30 },
    targets: {
      monthlyTargetAED: cfg.targets.monthlyGrossCommissionAED,
      annualTargetAED: cfg.targets.annualGrossCommissionAED,
      monthlyProgressPct,
      annualProgressPct,
      hitMonthlyTarget,
    },
    leaderboard: {
      totalXP,
      commissionXP,
      complianceXP,
      targetBonusXP,
      multiplier,
      rank: currentRank.rank,
      subdomainAccess: currentRank.subdomain,
      dailyUnlockQuota: currentRank.dailyUnlockQuota,
    },
  };
}
