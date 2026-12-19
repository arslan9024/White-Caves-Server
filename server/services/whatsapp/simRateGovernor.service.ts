/**
 * Stateful Per-SIM Rate Governor (AEG-042, AEG-046, AEG-043-P)
 *
 * Maintains persistent per-SIM `nextAvailableAt`, `sentThisHour`, `sentToday`,
 * and `batchStreakCount` state across restarts via an injectable persistence store
 * (defaulting to Prisma/in-memory cache) and orchestrates 3-bubble outreach delivery.
 */

import {
  computeNextCooldown,
  evaluateSimDispatch,
  maskPhoneNumber,
  resolveSimTier,
  shouldAutoPauseSim,
  type DispatchEligibility,
  type OutreachTrafficType,
  type SimAccountTier,
  type SimPacingState,
} from './antiBanPacing.fp';
import {
  splitCampaignOutreach,
  type CampaignOutreachPayload,
  type OutboundBubble,
} from './campaignMessageSplitter.fp';

import { PrismaSimRateStore } from './prismaSimRateStore';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service';
import { canSimExecuteFeature, resolveNinaFeatureForCampaign } from './fleet/fleetRolePermissions.fp';
import type { NinaCampaignFeature } from './fleet/fleetRoles.types';

export interface SimRateStateStore {
  load(simId: string): Promise<SimPacingState | null>;
  save(state: SimPacingState): Promise<void>;
}

export interface BubbleTransport {
  sendStateTyping(jid: string): Promise<void>;
  sendMessage(jid: string, text: string): Promise<void>;
  hasLeadRepliedSince(jid: string, since: Date): Promise<boolean>;
}

export interface ThreeBubbleDispatchResult {
  readonly completed: boolean;
  readonly abortedEarly: boolean;
  readonly bubblesSent: number;
  readonly nextAvailableAt: Date | null;
  readonly reason: string;
}

class InMemorySimRateStore implements SimRateStateStore {
  private readonly map = new Map<string, SimPacingState>();

  async load(simId: string): Promise<SimPacingState | null> {
    return this.map.get(simId) ?? null;
  }

  async save(state: SimPacingState): Promise<void> {
    this.map.set(state.simId, state);
  }
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SimRateGovernorService {
  private readonly store: SimRateStateStore;
  private readonly cache = new Map<string, SimPacingState>();

  constructor(store?: SimRateStateStore) {
    this.store = store ?? new PrismaSimRateStore();
  }

  private async getOrInitState(
    simId: string,
    tier: SimAccountTier,
    phoneNumber?: string
  ): Promise<SimPacingState> {
    const cached = this.cache.get(simId);
    if (cached) return cached;

    const loaded = await this.store.load(simId);
    if (loaded) {
      this.cache.set(simId, loaded);
      return loaded;
    }

    const initial: SimPacingState = {
      simId,
      phoneNumber,
      tier: resolveSimTier(tier, phoneNumber),
      probationDay: 1,
      nextAvailableAt: null,
      sentThisHour: 0,
      sentToday: 0,
      batchStreakCount: 0,
      consecutiveAckFailures: 0,
      isPaused: false,
      pauseReason: null,
    };
    this.cache.set(simId, initial);
    await this.store.save(initial);
    return initial;
  }

  public async canDispatch(
    simId: string,
    tier: SimAccountTier,
    nowDubai: Date = new Date(),
    options?: {
      phoneNumber?: string;
      trafficType?: OutreachTrafficType;
      ninaFeature?: NinaCampaignFeature;
    }
  ): Promise<DispatchEligibility> {
    const simIdentifier = options?.phoneNumber || simId;
    if (options?.ninaFeature) {
      const gate = await fleetRolePolicyService.canDispatchWithFeature(
        simIdentifier,
        options.ninaFeature
      );
      if (!gate.allowed) {
        return {
          allowed: false,
          reason: `POLICY_BLOCKED:${gate.reason}`,
          canSendColdCampaign: false,
          retryAfterMs: 0,
          maskedPhone: maskPhoneNumber(options?.phoneNumber ?? simId),
        };
      }
    } else {
      await fleetRolePolicyService.ensureBootstrapped();
      const registered =
        fleetRolePolicyService.getPolicyBySimSync(simId) ??
        (options?.phoneNumber ? fleetRolePolicyService.getPolicyBySimSync(options.phoneNumber) : null);
      if (registered || fleetRolePolicyService.isSimUnderReviewSync(simIdentifier)) {
        const inferredFeature = resolveNinaFeatureForCampaign({
          trafficType: options?.trafficType ?? 'COLD_CAMPAIGN',
        });
        const decision = canSimExecuteFeature(registered, inferredFeature);
        if (!decision.allowed) {
          return {
            allowed: false,
            reason: `POLICY_BLOCKED:${decision.reason}`,
            canSendColdCampaign: false,
            retryAfterMs: 0,
            maskedPhone: maskPhoneNumber(options?.phoneNumber ?? simId),
          };
        }
      }
    }
    const state = await this.getOrInitState(simId, tier, options?.phoneNumber);
    return evaluateSimDispatch(state, options?.trafficType ?? 'COLD_CAMPAIGN', nowDubai);
  }

  public async recordSequenceCompleted(
    simId: string,
    tier: SimAccountTier,
    completedAt: Date = new Date(),
    seed = Date.now()
  ): Promise<SimPacingState> {
    const current = await this.getOrInitState(simId, tier);
    const effectiveTier = resolveSimTier(current.tier, current.phoneNumber);
    const cooldown = computeNextCooldown(
      effectiveTier,
      current.batchStreakCount,
      completedAt,
      seed
    );

    const updated: SimPacingState = {
      ...current,
      nextAvailableAt: cooldown.nextAvailableAt,
      sentThisHour: current.sentThisHour + 1,
      sentToday: current.sentToday + 1,
      batchStreakCount: cooldown.batchStreakCount,
    };
    this.cache.set(simId, updated);
    await this.store.save(updated);
    return updated;
  }

  public async recordAckResult(simId: string, tier: SimAccountTier, ack: number): Promise<void> {
    const current = await this.getOrInitState(simId, tier);
    const nextFailures = ack < 1 ? current.consecutiveAckFailures + 1 : 0;
    const pauseCheck = shouldAutoPauseSim({ consecutiveAckFailures: nextFailures });

    const updated: SimPacingState = {
      ...current,
      consecutiveAckFailures: nextFailures,
      isPaused: pauseCheck.pause ? true : current.isPaused,
      pauseReason: pauseCheck.pause ? pauseCheck.reason : current.pauseReason,
    };
    this.cache.set(simId, updated);
    await this.store.save(updated);
  }

  public async pauseSim(simId: string, tier: SimAccountTier, reason: string): Promise<void> {
    const current = await this.getOrInitState(simId, tier);
    const updated: SimPacingState = {
      ...current,
      isPaused: true,
      pauseReason: reason,
    };
    this.cache.set(simId, updated);
    await this.store.save(updated);
  }

  /**
   * Executes the 3-bubble DH2 campaign sequence:
   *   Bubble 1 -> delayBeforeSendMs (abort if lead replies) -> Bubble 2 -> delayBeforeSendMs -> Bubble 3
   * Immediately records `nextAvailableAt` upon completion.
   */
  public async dispatchThreeBubbles(params: {
    simId: string;
    tier: SimAccountTier;
    phoneNumber?: string;
    jid: string;
    payload: CampaignOutreachPayload;
    transport: BubbleTransport;
    trafficType?: OutreachTrafficType;
    ninaFeature?: NinaCampaignFeature;
    nowDubai?: Date;
  }): Promise<ThreeBubbleDispatchResult> {
    const now = params.nowDubai ?? new Date();
    const eligibility = await this.canDispatch(params.simId, params.tier, now, {
      phoneNumber: params.phoneNumber,
      trafficType: params.trafficType ?? 'COLD_CAMPAIGN',
      ninaFeature: params.ninaFeature,
    });

    if (!eligibility.allowed) {
      return {
        completed: false,
        abortedEarly: false,
        bubblesSent: 0,
        nextAvailableAt: null,
        reason: `${eligibility.reason} (${maskPhoneNumber(params.phoneNumber)})`,
      };
    }

    const bubbles: readonly OutboundBubble[] = splitCampaignOutreach(params.payload);
    const startedAt = new Date();
    let bubblesSent = 0;

    for (const bubble of bubbles) {
      if (bubble.delayBeforeSendMs > 0) {
        await sleepMs(bubble.delayBeforeSendMs);
        const replied = await params.transport.hasLeadRepliedSince(params.jid, startedAt);
        if (replied) {
          const updated = await this.recordSequenceCompleted(params.simId, params.tier, new Date());
          return {
            completed: false,
            abortedEarly: true,
            bubblesSent,
            nextAvailableAt: updated.nextAvailableAt,
            reason: 'LEAD_REPLIED_EARLY',
          };
        }
      }

      await params.transport.sendStateTyping(params.jid);
      await params.transport.sendMessage(params.jid, bubble.text);
      bubblesSent += 1;
    }

    const updated = await this.recordSequenceCompleted(params.simId, params.tier, new Date());
    return {
      completed: true,
      abortedEarly: false,
      bubblesSent,
      nextAvailableAt: updated.nextAvailableAt,
      reason: 'OK',
    };
  }
}

export const simRateGovernor = new SimRateGovernorService();
