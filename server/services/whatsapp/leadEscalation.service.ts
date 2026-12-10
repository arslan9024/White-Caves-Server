/**
 * Primary Master Account Escalation & Handoff Service
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (OOP service)
 */

import { db as prisma } from '../../db';
import { maskPhoneForLog } from '../ai/phoneNormalizer.fp';

export const MASTER_SIM_ID = 'SIM_1_MASTER';
export const MASTER_SIM_PHONE = '+971505110636';

export interface EscalationResult {
  leadId: string;
  fromSimId: string;
  toSimId: string;
  escalated: boolean;
  reason: string;
}

export class LeadEscalationService {
  /**
   * Escalates a HOT or DEAL lead to the Primary Master Account (+971505110636),
   * preserving originSimId for attribution and muting secondary outreach SIMs.
   */
  async escalateToMaster(
    leadId: string,
    fromSimId: string,
    triggerReason: string,
    options: { dryRun?: boolean; isDeal?: boolean } = {},
  ): Promise<EscalationResult> {
    const dryRun = options.dryRun ?? true;
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: { id: true, phone: true, scoreTier: true, scoreBreakdown: true, tags: true },
    });

    if (!lead) {
      return {
        leadId,
        fromSimId,
        toSimId: MASTER_SIM_ID,
        escalated: false,
        reason: 'LEAD_NOT_FOUND',
      };
    }

    const breakdown = (lead.scoreBreakdown as Record<string, unknown> | null) ?? {};
    if (breakdown.activeOwnerSimId === MASTER_SIM_ID && breakdown.isDealLocked === true) {
      return {
        leadId,
        fromSimId,
        toSimId: MASTER_SIM_ID,
        escalated: false,
        reason: 'ALREADY_LOCKED_TO_MASTER',
      };
    }

    if (!dryRun) {
      const updatedTags = Array.from(new Set([...(lead.tags || []), 'MASTER_ESCALATED', 'SUPPRESS_OUTREACH_SIMS']));
      await prisma.lead.update({
        where: { id: leadId },
        data: {
          scoreTier: 'HOT',
          score: 90,
          lockStatus: 'LOCKED',
          tags: updatedTags,
          scoreBreakdown: {
            ...breakdown,
            originSimId: breakdown.originSimId ?? fromSimId,
            activeOwnerSimId: MASTER_SIM_ID,
            masterPhone: MASTER_SIM_PHONE,
            isDealLocked: options.isDeal ?? false,
            escalatedAt: new Date().toISOString(),
            escalationReason: triggerReason,
          } as object,
        },
      });
    }

    console.info(
      `[LeadEscalation] ${dryRun ? '[DRY-RUN] ' : ''}Escalated ${maskPhoneForLog(lead.phone)} from ${fromSimId} -> ${MASTER_SIM_ID} (${triggerReason})`,
    );

    return {
      leadId,
      fromSimId,
      toSimId: MASTER_SIM_ID,
      escalated: true,
      reason: triggerReason,
    };
  }
}

export const leadEscalationService = new LeadEscalationService();
