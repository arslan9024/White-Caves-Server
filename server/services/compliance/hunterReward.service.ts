import {
  computeNextHunterTier,
  evaluateFourKeyMatch,
  FourKeyInput,
  getDailyQuotaForTier,
  HUNTER_COMPLIANCE_POINTS_PER_MATCH,
  HunterPropertyRecord,
  HunterTierCode,
  isHunterInCooldown,
} from './hunterUnlock.fp.js';

export interface HunterAccountState {
  hunterId: string;
  role: string;
  tier: HunterTierCode;
  dailyUnlocksUsed: number;
  consecutiveStrikes: number;
  lastStrikeAtMs: number | null;
  verifiedCount: number;
  closedDealsCount: number;
  complianceScore: number;
}

export interface ComplianceRewardLogEntry {
  hunterId: string;
  propertyId: string;
  dewaPremiseNo: string;
  pointsAwarded: number;
  verifiedAtIso: string;
}

export interface HunterRewardRepository {
  getHunterState(hunterId: string): Promise<HunterAccountState | null>;
  findPropertyByUnitAndCluster(input: FourKeyInput): Promise<HunterPropertyRecord | null>;
  recordSuccessfulUnlock(
    hunterId: string,
    entry: ComplianceRewardLogEntry,
    nextTier: HunterTierCode
  ): Promise<void>;
  recordFailedAttempt(hunterId: string, nowMs: number): Promise<void>;
}

export interface VerifyUnlockResponse {
  status: number;
  body: {
    verified: boolean;
    error?: string;
    failedFields?: string[];
    tier?: HunterTierCode;
    dailyQuotaRemaining?: number;
    complianceScore?: number;
    payload?: {
      propertyId: string;
      ownerName: string | null;
      ownerMobile: string | null;
      occupancyStatus: string | null;
      compliancePointsAwarded: number;
    } | null;
  };
}

const ALLOWED_HUNTER_ROLES = new Set([
  'ROLE_HUNTER',
  'ROLE_AGENT_INTERNAL',
  'ROLE_MD_FLOOR13',
  'MD',
  'ADMIN',
]);

export class HunterRewardService {
  constructor(private readonly repo: HunterRewardRepository) {}

  async verifyAndUnlock(
    hunterId: string,
    role: string,
    input: FourKeyInput,
    nowMs: number = Date.now()
  ): Promise<VerifyUnlockResponse> {
    if (!ALLOWED_HUNTER_ROLES.has(role)) {
      return {
        status: 403,
        body: { verified: false, error: 'FORBIDDEN_ROLE', payload: null },
      };
    }

    const state = await this.repo.getHunterState(hunterId);
    if (!state) {
      return {
        status: 404,
        body: { verified: false, error: 'HUNTER_NOT_FOUND', payload: null },
      };
    }

    if (isHunterInCooldown(state.consecutiveStrikes, state.lastStrikeAtMs, nowMs)) {
      return {
        status: 429,
        body: {
          verified: false,
          error: 'ANTI_SCRAPING_COOLDOWN_ACTIVE',
          payload: null,
        },
      };
    }

    const dailyQuota = getDailyQuotaForTier(state.tier);
    if (state.dailyUnlocksUsed >= dailyQuota) {
      return {
        status: 429,
        body: {
          verified: false,
          error: 'DAILY_UNLOCK_QUOTA_EXCEEDED',
          tier: state.tier,
          dailyQuotaRemaining: 0,
          payload: null,
        },
      };
    }

    const property = await this.repo.findPropertyByUnitAndCluster(input);
    if (!property) {
      await this.repo.recordFailedAttempt(hunterId, nowMs);
      return {
        status: 404,
        body: {
          verified: false,
          error: 'PROPERTY_NOT_FOUND',
          failedFields: ['dewa', 'unit', 'clusterName', 'clusterNumber'],
          payload: null,
        },
      };
    }

    const match = evaluateFourKeyMatch(input, property);
    if (!match.verified || !match.payload) {
      await this.repo.recordFailedAttempt(hunterId, nowMs);
      return {
        status: 422,
        body: {
          verified: false,
          error: 'FOUR_KEY_MISMATCH',
          failedFields: match.failedFields,
          payload: null,
        },
      };
    }

    const nextVerifiedCount = state.verifiedCount + 1;
    const nextTier = computeNextHunterTier(nextVerifiedCount, state.closedDealsCount);
    const nextScore = state.complianceScore + HUNTER_COMPLIANCE_POINTS_PER_MATCH;

    await this.repo.recordSuccessfulUnlock(
      hunterId,
      {
        hunterId,
        propertyId: property.id,
        dewaPremiseNo: input.dewaPremiseNo,
        pointsAwarded: HUNTER_COMPLIANCE_POINTS_PER_MATCH,
        verifiedAtIso: new Date(nowMs).toISOString(),
      },
      nextTier
    );

    return {
      status: 200,
      body: {
        verified: true,
        tier: nextTier,
        dailyQuotaRemaining: Math.max(0, getDailyQuotaForTier(nextTier) - (state.dailyUnlocksUsed + 1)),
        complianceScore: nextScore,
        payload: match.payload,
      },
    };
  }
}
