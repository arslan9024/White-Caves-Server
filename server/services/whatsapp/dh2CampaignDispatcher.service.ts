// server/services/whatsapp/dh2CampaignDispatcher.service.ts (< 350 lines | AEG-042 & AEG-046)
import {
  computeDispatchDelayMs,
  isWithinDubaiQuietHours,
  sanitizeOutboundCampaignCopy,
} from './campaignDispatch.fp';
import { simRateGovernor } from './simRateGovernor.service';
import type { SimAccountTier } from './antiBanPacing.fp';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service';
import { canSimExecuteFeature } from './fleet/fleetRolePermissions.fp';
import type { NinaCampaignFeature } from './fleet/fleetRoles.types';

export interface Dh2SimSlot {
  readonly simId: string;
  readonly status: 'READY' | 'PROBATION' | 'UNDER_REVIEW' | 'PAUSED';
  readonly remainingDailyQuota: number;
  readonly phoneNumber?: string;
}

export interface Dh2LeadItem {
  readonly leadId: string;
  readonly queueName: string;
  readonly phone: string;
  readonly messageText: string;
}

export interface DispatchBatchResult {
  readonly ok: boolean;
  readonly blockedByQuietHours: boolean;
  readonly dispatchedCount: number;
  readonly skippedCount: number;
  readonly dryRun: boolean;
}

export class Dh2CampaignDispatcherService {
  private isSimPolicyEligible(
    sim: Dh2SimSlot,
    options?: { ninaFeature?: NinaCampaignFeature; enforceFleetPolicy?: boolean }
  ): boolean {
    const identifier = sim.phoneNumber ?? sim.simId;
    if (fleetRolePolicyService.isSimUnderReviewSync(identifier) || fleetRolePolicyService.isSimUnderReviewSync(sim.simId)) {
      return false;
    }
    const policy =
      fleetRolePolicyService.getPolicyBySimSync(sim.simId) ??
      (sim.phoneNumber ? fleetRolePolicyService.getPolicyBySimSync(sim.phoneNumber) : null);
    const feature: NinaCampaignFeature = options?.ninaFeature ?? 'COLD_LEAD_OUTREACH';
    if (options?.enforceFleetPolicy || options?.ninaFeature) {
      return canSimExecuteFeature(policy, feature).allowed;
    }
    return !policy || canSimExecuteFeature(policy, feature).allowed;
  }

  public selectEligibleSim(
    sims: readonly Dh2SimSlot[],
    options?: { ninaFeature?: NinaCampaignFeature; enforceFleetPolicy?: boolean }
  ): Dh2SimSlot | null {
    return (
      sims.find(
        (s) =>
          (s.status === 'READY' || s.status === 'PROBATION') &&
          s.remainingDailyQuota > 0 &&
          this.isSimPolicyEligible(s, options)
      ) ?? null
    );
  }

  public async dispatchBatch(
    leads: readonly Dh2LeadItem[],
    sims: readonly Dh2SimSlot[],
    options: {
      dryRun: boolean;
      batchSize: number;
      nowUtc?: Date;
      ninaFeature?: NinaCampaignFeature;
      enforceFleetPolicy?: boolean;
    },
    sendFn: (simId: string, phone: string, text: string) => Promise<{ ack: number }>
  ): Promise<DispatchBatchResult> {
    await fleetRolePolicyService.ensureBootstrapped();
    if (isWithinDubaiQuietHours(options.nowUtc)) {
      return {
        ok: false,
        blockedByQuietHours: true,
        dispatchedCount: 0,
        skippedCount: leads.length,
        dryRun: options.dryRun,
      };
    }

    const batch = leads.slice(0, Math.max(1, options.batchSize));
    let dispatchedCount = 0;
    let skippedCount = 0;

    for (const lead of batch) {
      const sim = this.selectEligibleSim(sims, {
        ninaFeature: options.ninaFeature,
        enforceFleetPolicy: options.enforceFleetPolicy,
      });
      if (!sim) {
        skippedCount += 1;
        continue;
      }
      const cleanCopy = sanitizeOutboundCampaignCopy(lead.messageText);
      const _delayMs = computeDispatchDelayMs(2_500, sim.status === 'PROBATION');
      if (!options.dryRun) {
        const tier: SimAccountTier = sim.status === 'PROBATION' ? 'PROBATION' : 'HUNTER';
        const jid = lead.phone.includes('@') ? lead.phone : `${lead.phone.replace(/\D/g, '')}@c.us`;
        const bubbleResult = await simRateGovernor.dispatchThreeBubbles({
          simId: sim.simId,
          tier,
          phoneNumber: sim.phoneNumber,
          jid,
          ...(options.ninaFeature ? { ninaFeature: options.ninaFeature } : {}),
          payload: {
            leadName: lead.leadId,
            cluster: lead.queueName,
            propertyInquiry: cleanCopy,
          },
          transport: {
            sendStateTyping: async () => undefined,
            sendMessage: async (_targetJid, text) => {
              const res = await sendFn(sim.simId, lead.phone, text);
              if (res.ack < 1) {
                throw new Error('SEND_ACK_FAILED');
              }
            },
            hasLeadRepliedSince: async () => false,
          },
          nowDubai: options.nowUtc,
        });
        if (!bubbleResult.completed) {
          skippedCount += 1;
          continue;
        }
      }
      dispatchedCount += 1;
    }

    return {
      ok: true,
      blockedByQuietHours: false,
      dispatchedCount,
      skippedCount,
      dryRun: options.dryRun,
    };
  }
}
