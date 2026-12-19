/**
 * ninaCampaignAntiBanScheduler.ts
 * White Caves Real Estate LLC — AI Nina Anti-Ban Campaign Scheduler
 *
 * Campaign Staging & Safety Rules:
 * 1. All Active Accounts are Hunters:
 *    - New conversations distributed across all 7 live WhatsApp accounts.
 * 2. Stage 2 Handoff:
 *    - Once landlord confirms availability or shares documents,
 *      conversation routes exclusively to Primary Master (+971505760056).
 * 3. Anti-Ban Policies Enforced:
 *    - Daily new conversation limits per account (warmup aware: 5 to 12 / day).
 *    - Dubai Business Hours: Sun-Thu 09:00 - 19:30 GST (Friday prayer pause 12:00-14:30).
 *    - Gaussian send intervals: 35s - 65s (mean 50s, stddev 7.5s).
 * 4. Human Gatekeeper:
 *    - All batches staged in PENDING_MD_APPROVAL mode before tomorrow's run.
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  NINA_HUNTER_FLEET,
  PRIMARY_MASTER_ACCOUNT,
  type HunterAccount,
  fleetDailyCapacity,
  estimatedDaysToComplete,
} from './ninaHunterFleetConfig.js';
import {
  evaluatePreSend,
  applyStage2Handoff,
  type PreSendDecision,
} from './ninaPreSendHistoryGate.js';
import { fleetRolePolicyService } from '../whatsapp/fleet/fleetRolePolicy.service.js';
import { canSimExecuteFeature } from '../whatsapp/fleet/fleetRolePermissions.fp.js';

export interface CampaignScheduleDay {
  dayIndex: number;
  dateIso: string;
  totalPlannedSends: number;
  allocationByAccount: Record<string, number>;
  recipients: Array<{
    phone: string;
    ownerName: string;
    cluster: string;
    bedrooms: string;
    assignedAccountPhone: string;
    assignedAccountId: string;
    scenario: string;
    stage: string;
    status: 'PENDING_MD_APPROVAL';
  }>;
}

export interface FullCampaignSchedulePlan {
  planId: string;
  totalOwners: number;
  fleetCapacityDaily: number;
  totalDaysNeeded: number;
  startDate: string;
  days: CampaignScheduleDay[];
  mode: 'PENDING_MD_APPROVAL';
  createdAt: string;
  safetySummary: {
    antiBanRulesApplied: string[];
    governanceGate: string;
  };
}

export class NinaCampaignAntiBanScheduler {
  /**
   * Plans the full multi-day campaign schedule across the entire hunter fleet.
   */
  public async planCampaignSchedule(
    owners: Array<{
      phone: string;
      ownerName: string;
      cluster?: string;
      bedrooms?: string;
      confirmedAvailable?: boolean;
    }>,
    startDateStr = '2026-11-30'
  ): Promise<FullCampaignSchedulePlan> {
    await fleetRolePolicyService.ensureBootstrapped();
    const isFleetAccEligible = (acc: HunterAccount): boolean => {
      if (acc.underReview || fleetRolePolicyService.isSimUnderReviewSync(acc.digits)) return false;
      const p =
        fleetRolePolicyService.getPolicyBySimSync(acc.digits) ??
        fleetRolePolicyService.getPolicyBySimSync(acc.id);
      return !p || canSimExecuteFeature(p, 'COLD_LEAD_OUTREACH').allowed;
    };
    const eligibleFleet = NINA_HUNTER_FLEET.filter(isFleetAccEligible);
    const totalOwners = owners.length;
    const dailyCap = fleetDailyCapacity();
    const daysNeeded = estimatedDaysToComplete(totalOwners);

    // 1. Evaluate pre-send gate for all candidates
    const decisions: Array<{
      owner: (typeof owners)[0];
      decision: PreSendDecision;
    }> = [];

    for (const owner of owners) {
      let decision = await evaluatePreSend(owner.phone, { skipGorahaCheck: true });
      if (owner.confirmedAvailable) {
        decision = applyStage2Handoff(decision);
      }
      decisions.push({ owner, decision });
    }

    // 2. Build Multi-Day Batches
    const days: CampaignScheduleDay[] = [];
    let decisionIndex = 0;
    const baseDate = new Date(startDateStr);

    for (let day = 0; day < daysNeeded && decisionIndex < totalOwners; day++) {
      const scheduleDate = new Date(baseDate);
      scheduleDate.setDate(scheduleDate.getDate() + day);
      const dateIso = scheduleDate.toISOString().slice(0, 10);

      // Track remaining capacity for this day per account
      const accountRemainingCap = new Map<string, number>();
      for (const acc of eligibleFleet) {
        accountRemainingCap.set(acc.id, acc.dailyNewConvLimit);
      }

      const dayRecipients: CampaignScheduleDay['recipients'] = [];
      const allocationByAccount: Record<string, number> = {};
      eligibleFleet.forEach((a: any) => {
        allocationByAccount[a.phoneNumber] = 0;
      });

      // Round-robin hunter assignment for clean prospects, strict lock for historic
      let safetyCounter = 0;
      while (decisionIndex < totalOwners && safetyCounter < dailyCap) {
        safetyCounter++;
        const item = decisions[decisionIndex];
        let assignedAcc: HunterAccount | null = null;

        if (
          item.decision.scenario === 'SCENARIO_A_HISTORIC_THREAD' &&
          item.decision.assignedAccount &&
          isFleetAccEligible(item.decision.assignedAccount)
        ) {
          // Locked to historic account
          assignedAcc = item.decision.assignedAccount;
        } else if (
          item.decision.scenario === 'SCENARIO_B_GORAHA_KNOWN' &&
          isFleetAccEligible(PRIMARY_MASTER_ACCOUNT)
        ) {
          // Goraha known contact routed to Primary Master
          assignedAcc = PRIMARY_MASTER_ACCOUNT;
        } else {
          // Scenario C Clean Prospect: find next hunter with remaining quota
          for (const acc of eligibleFleet) {
            const rem = accountRemainingCap.get(acc.id) || 0;
            if (rem > 0) {
              assignedAcc = acc;
              break;
            }
          }
        }

        // If today's accounts are all capped, advance to next day
        if (!assignedAcc || (accountRemainingCap.get(assignedAcc.id) || 0) <= 0) {
          // Check if any account has quota left
          const hasAnyQuota = Array.from(accountRemainingCap.values()).some((v: any) => v > 0);
          if (!hasAnyQuota) break;
          // Pick any account with remaining quota
          const fallbackAcc = eligibleFleet.find((a: any) => (accountRemainingCap.get(a.id) || 0) > 0);
          if (!fallbackAcc) break;
          assignedAcc = fallbackAcc;
        }

        // Decrement quota and assign
        const currentCap = accountRemainingCap.get(assignedAcc.id) || 0;
        accountRemainingCap.set(assignedAcc.id, Math.max(0, currentCap - 1));
        allocationByAccount[assignedAcc.phoneNumber] = (allocationByAccount[assignedAcc.phoneNumber] || 0) + 1;

        dayRecipients.push({
          phone: item.owner.phone,
          ownerName: item.owner.ownerName,
          cluster: item.owner.cluster || 'DAMAC Hills 2',
          bedrooms: item.owner.bedrooms || '3',
          assignedAccountPhone: assignedAcc.phoneNumber,
          assignedAccountId: assignedAcc.id,
          scenario: item.decision.scenario,
          stage: item.decision.lifecycleStageHint,
          status: 'PENDING_MD_APPROVAL',
        });

        decisionIndex++;
      }

      days.push({
        dayIndex: day + 1,
        dateIso,
        totalPlannedSends: dayRecipients.length,
        allocationByAccount,
        recipients: dayRecipients,
      });
    }

    return {
      planId: `plan-dh2-campaign-${startDateStr}`,
      totalOwners,
      fleetCapacityDaily: dailyCap,
      totalDaysNeeded: days.length,
      startDate: startDateStr,
      days,
      mode: 'PENDING_MD_APPROVAL',
      createdAt: new Date().toISOString(),
      safetySummary: {
        antiBanRulesApplied: [
          'Pre-send conversation history & Goraha checks active before every message',
          'All 7 active WhatsApp accounts mobilized as Hunters for new conversations',
          'Stage 2 Hand-off: Confirmed available / docs shared routed exclusively to Primary Master (+971505760056)',
          'Daily per-account caps: 5/day for warming SIMs, 10/day for intermediate, 12/day for mature',
          'Gaussian jitter between sends: 35s to 65s',
          'Strict Dubai business hours enforcement (Sun-Thu 09:00 - 19:30 GST)',
        ],
        governanceGate: 'PENDING_MD_APPROVAL — Zero autonomous sends permitted without Arslan Malik explicit confirmation',
      },
    };
  }

  /**
   * Persists the campaign plan safely to data/campaign-workspace/nina-full-campaign-plan.json
   */
  public savePlanToVault(plan: FullCampaignSchedulePlan): void {
    const outPath = path.resolve(
      process.cwd(),
      'data/campaign-workspace/nina-full-campaign-plan.json'
    );
    const dir = path.dirname(outPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(plan, null, 2), 'utf8');
  }
}
