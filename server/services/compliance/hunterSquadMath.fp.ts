/**
 * AEGIS V6.0 — Hunter Team Leader Squad, Override & XP Engine (AEG-047 Squad Extension)
 * Agreement: Hunter Team Leader (Min 3, Max 9 squad members per 1-12-9 Mesh geometry)
 * Targets: 10K AED/mo individual | 120K AED/yr | Team Override XP + Promotion Path
 * File Constraint: Strict < 350 lines (AEG-042), Pure FP math (AEG-046).
 */

export type SquadLeaderRank =
  | 'SQUAD_LEADER_PROBATION'
  | 'SENIOR_SQUAD_LEADER'
  | 'SUPERVISOR_PROMOTED'
  | 'ASSISTANT_MANAGER_120K_CAPTAIN';

export interface SquadLeaderPromotionTier {
  readonly level: number;
  readonly rank: SquadLeaderRank;
  readonly subdomain: string;
  readonly minSquadSize: number;
  readonly minPersonalOrTeamGrossAED: number;
  readonly minTotalXP: number;
  readonly unlocks: readonly string[];
}

export const SQUAD_LEADER_CONFIG = {
  roleCode: 'ROLE_HUNTER_TEAM_LEADER',
  minActiveMembers: 3,
  maxActiveMembers: 9,
  commissionSplits: {
    personalDealHunterShare: 0.7,
    personalDealHouseShare: 0.3,
    recruitDealHunterShare: 0.6,
    recruitDealLeaderOverride: 0.1,
    recruitDealHouseShare: 0.3,
  },
  squadXpWeights: {
    activeMemberRecruitedAndVerified: 100,
    belowMinSquadPenaltyMonthly: -250,
    memberFourKeyVerificationXP: 5,
    memberDealClosureBonusXP: 150,
    squadSizeMultiplierPerMember: 0.05,
    fullSquad9BonusXP: 1000,
  },
} as const;

export const TEAM_LEADER_PROMOTION_LADDER: readonly SquadLeaderPromotionTier[] = [
  {
    level: 1,
    rank: 'SQUAD_LEADER_PROBATION',
    subdomain: 'whitecaves.com',
    minSquadSize: 3,
    minPersonalOrTeamGrossAED: 10000,
    minTotalXP: 2000,
    unlocks: [
      'Squad roster & training dashboard',
      '10% override on 3-9 recruits',
      '15 daily 4-key unlocks',
    ],
  },
  {
    level: 2,
    rank: 'SENIOR_SQUAD_LEADER',
    subdomain: 'whitecaves.com',
    minSquadSize: 5,
    minPersonalOrTeamGrossAED: 40000,
    minTotalXP: 6500,
    unlocks: [
      'Approve recruit 4-key flags',
      'Dedicated cluster assignment in DH2',
      '35 daily 4-key unlocks',
    ],
  },
  {
    level: 3,
    rank: 'SUPERVISOR_PROMOTED',
    subdomain: 'whitecaves.com',
    minSquadSize: 7,
    minPersonalOrTeamGrossAED: 80000,
    minTotalXP: 12000,
    unlocks: [
      'Promoted to whitecaves.com Supervisor desk',
      'RERA onboarding',
      'AI assistant delegation (Zoe mesh)',
    ],
  },
  {
    level: 4,
    rank: 'ASSISTANT_MANAGER_120K_CAPTAIN',
    subdomain: 'whitecaves.com',
    minSquadSize: 9,
    minPersonalOrTeamGrossAED: 120000,
    minTotalXP: 22000,
    unlocks: [
      'Level 3 Assistant Manager seat',
      'Full 9-agent squad override',
      'Floor 6 Sales/Leasing Leadership',
    ],
  },
] as const;

export interface SquadLeaderMetricsInput {
  personalGrossAED: number;
  teamMembersGrossAED: number;
  activeTrainedMembersCount: number;
  personalVerifiedCount: number;
  memberVerifiedCount: number;
  memberClosedDealsCount: number;
  mistakeCount: number;
}

export interface SquadLeaderMetricsResult {
  squad: {
    activeMembers: number;
    minRequired: number;
    maxCap: number;
    meetsMinSquad: boolean;
    squadMultiplier: number;
  };
  earnings: {
    personalNetAED: number;
    leaderOverrideAED: number;
    totalLeaderEarningsAED: number;
    totalGrossGeneratedAED: number;
  };
  leaderboard: {
    totalXP: number;
    baseXP: number;
    rank: SquadLeaderRank;
    subdomainAccess: string;
  };
}

export function calculateSquadLeaderMetrics({
  personalGrossAED,
  teamMembersGrossAED,
  activeTrainedMembersCount,
  personalVerifiedCount,
  memberVerifiedCount,
  memberClosedDealsCount,
  mistakeCount,
}: SquadLeaderMetricsInput): SquadLeaderMetricsResult {
  const cfg = SQUAD_LEADER_CONFIG;
  const clampedMembers = Math.min(
    cfg.maxActiveMembers,
    Math.max(0, activeTrainedMembersCount)
  );
  const meetsMinSquad = clampedMembers >= cfg.minActiveMembers;

  const personalNetAED = Number(
    (personalGrossAED * cfg.commissionSplits.personalDealHunterShare).toFixed(2)
  );
  const leaderOverrideAED = Number(
    (teamMembersGrossAED * cfg.commissionSplits.recruitDealLeaderOverride).toFixed(2)
  );
  const totalLeaderEarningsAED = Number(
    (personalNetAED + leaderOverrideAED).toFixed(2)
  );
  const totalGrossGeneratedAED = Number(
    (personalGrossAED + teamMembersGrossAED).toFixed(2)
  );

  const personalRevenueXP = Math.floor(personalGrossAED / 100) * 10;
  const squadRevenueXP = Math.floor(teamMembersGrossAED / 100) * 4;
  const complianceXP =
    personalVerifiedCount * 15 +
    memberVerifiedCount * cfg.squadXpWeights.memberFourKeyVerificationXP -
    mistakeCount * 10;
  const trainingXP =
    clampedMembers * cfg.squadXpWeights.activeMemberRecruitedAndVerified +
    memberClosedDealsCount * cfg.squadXpWeights.memberDealClosureBonusXP +
    (clampedMembers === cfg.maxActiveMembers
      ? cfg.squadXpWeights.fullSquad9BonusXP
      : 0) +
    (!meetsMinSquad ? cfg.squadXpWeights.belowMinSquadPenaltyMonthly : 0);

  const baseXP = Math.max(
    0,
    personalRevenueXP + squadRevenueXP + complianceXP + trainingXP
  );
  const squadMultiplier = meetsMinSquad
    ? Number(
        (1 + clampedMembers * cfg.squadXpWeights.squadSizeMultiplierPerMember).toFixed(2)
      )
    : 1.0;
  const totalXP = Math.round(baseXP * squadMultiplier);

  const currentTier =
    [...TEAM_LEADER_PROMOTION_LADDER]
      .reverse()
      .find(
        (t) =>
          clampedMembers >= t.minSquadSize &&
          totalGrossGeneratedAED >= t.minPersonalOrTeamGrossAED &&
          totalXP >= t.minTotalXP
      ) ?? TEAM_LEADER_PROMOTION_LADDER[0];

  return {
    squad: {
      activeMembers: clampedMembers,
      minRequired: cfg.minActiveMembers,
      maxCap: cfg.maxActiveMembers,
      meetsMinSquad,
      squadMultiplier,
    },
    earnings: {
      personalNetAED,
      leaderOverrideAED,
      totalLeaderEarningsAED,
      totalGrossGeneratedAED,
    },
    leaderboard: {
      totalXP,
      baseXP,
      rank: currentTier.rank,
      subdomainAccess: currentTier.subdomain,
    },
  };
}

export type GovernanceTier = 'INDIVIDUAL' | 'PROVISIONAL_PAIR' | 'CAPTAIN';
export type CaptainUnlockPath = 'LONE_WOLF_SOLO_3X' | 'SQUAD_BUILDER_TEAM_3X' | 'NONE';
export type ScoreboardGateStatus =
  | 'TERMINATION_REVIEW'
  | 'LEADERBOARD_ELIGIBLE'
  | 'CAPTAIN_ACTIVE'
  | 'DEMOTED_TO_50_50';

export const ONE_X_THREE_X_CONSTANTS = {
  individualMonthlyAED: 10000,
  individualAnnualAED: 120000,
  captainMonthlyAED: 30000,
  captainAnnualAED: 360000,
  minCaptainHeadcount: 3,
  maxCaptainHeadcount: 9,
  individualSplit: 0.5,
  captainSplit: 0.7,
} as const;

export interface CaptainTierEvaluationInput {
  headcount: number;
  personalMonthlyAED: number;
  teamMembersMonthlyAED: number;
  wasPreviouslyCaptain?: boolean;
}

export interface CaptainTierEvaluationResult {
  tier: GovernanceTier;
  unlockPath: CaptainUnlockPath;
  effectiveSplit: number;
  monthlyTargetAED: number;
  annualTargetAED: number;
  combinedMonthlyAED: number;
  autoDemoted: boolean;
  scoreboardStatus: ScoreboardGateStatus;
}

/**
 * Evaluates the 1x Individual (10K/mo, 50/50) vs 3x Captain (30K/mo, 70/30)
 * governance law, including Provisional Pair (2 people) and Strict Demotion Gate.
 */
export function evaluateCaptainTierAndDemotion(
  input: CaptainTierEvaluationInput
): CaptainTierEvaluationResult {
  const c = ONE_X_THREE_X_CONSTANTS;
  const headcount = Math.max(1, Math.min(c.maxCaptainHeadcount, Math.floor(input.headcount)));
  const combinedMonthlyAED = Number(
    (input.personalMonthlyAED + input.teamMembersMonthlyAED).toFixed(2)
  );

  const solo3x = input.personalMonthlyAED >= c.captainMonthlyAED;
  const squad3x = headcount >= c.minCaptainHeadcount && combinedMonthlyAED >= c.captainMonthlyAED;

  if (solo3x || squad3x) {
    return {
      tier: 'CAPTAIN',
      unlockPath: solo3x ? 'LONE_WOLF_SOLO_3X' : 'SQUAD_BUILDER_TEAM_3X',
      effectiveSplit: c.captainSplit,
      monthlyTargetAED: c.captainMonthlyAED,
      annualTargetAED: c.captainAnnualAED,
      combinedMonthlyAED,
      autoDemoted: false,
      scoreboardStatus: 'CAPTAIN_ACTIVE',
    };
  }

  const tier: GovernanceTier = headcount === 2 ? 'PROVISIONAL_PAIR' : 'INDIVIDUAL';
  const autoDemoted = Boolean(input.wasPreviouslyCaptain);
  const scoreboardStatus: ScoreboardGateStatus = autoDemoted
    ? 'DEMOTED_TO_50_50'
    : input.personalMonthlyAED >= c.individualMonthlyAED
      ? 'LEADERBOARD_ELIGIBLE'
      : 'TERMINATION_REVIEW';

  return {
    tier,
    unlockPath: 'NONE',
    effectiveSplit: c.individualSplit,
    monthlyTargetAED: c.individualMonthlyAED,
    annualTargetAED: c.individualAnnualAED,
    combinedMonthlyAED,
    autoDemoted,
    scoreboardStatus,
  };
}
