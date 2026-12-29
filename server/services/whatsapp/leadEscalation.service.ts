/**
 * Primary Master Account Escalation & Handoff Service
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (OOP service)
 */

import { db as prisma } from '../../db';
import { maskPhoneForLog } from '../ai/phoneNormalizer.fp';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants';

export const MASTER_PHONE_DIGITS = FLEET_MASTER_PHONE_DIGITS;
export const MASTER_SIM_PHONE = '+971505760056';

export interface EscalationResult {
  leadId: string;
  fromPhoneDigits: string;
  toPhoneDigits: string;
  escalated: boolean;
  reason: string;
}

export class LeadEscalationService {
  /**
   * Escalates a HOT or DEAL lead to the Primary Master Account (+971505760056),
   * preserving originPhoneDigits for attribution and muting secondary outreach SIMs.
   */
  async escalateToMaster(
    leadId: string,
    fromPhoneDigits: string,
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
        fromPhoneDigits,
        toPhoneDigits: MASTER_PHONE_DIGITS,
        escalated: false,
        reason: 'LEAD_NOT_FOUND',
      };
    }

    const breakdown = (lead.scoreBreakdown as Record<string, unknown> | null) ?? {};
    if (breakdown.activeOwnerPhoneDigits === MASTER_PHONE_DIGITS && breakdown.isDealLocked === true) {
      return {
        leadId,
        fromPhoneDigits,
        toPhoneDigits: MASTER_PHONE_DIGITS,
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
            originPhoneDigits: breakdown.originPhoneDigits ?? fromPhoneDigits,
            activeOwnerPhoneDigits: MASTER_PHONE_DIGITS,
            masterPhone: MASTER_SIM_PHONE,
            isDealLocked: options.isDeal ?? false,
            escalatedAt: new Date().toISOString(),
            escalationReason: triggerReason,
          } as object,
        },
      });
    }

    console.info(
      `[LeadEscalation] ${dryRun ? '[DRY-RUN] ' : ''}Escalated ${maskPhoneForLog(lead.phone)} from ${fromPhoneDigits} -> ${MASTER_PHONE_DIGITS} (${triggerReason})`,
    );

    return {
      leadId,
      fromPhoneDigits,
      toPhoneDigits: MASTER_PHONE_DIGITS,
      escalated: true,
      reason: triggerReason,
    };
  }
}

export const leadEscalationService = new LeadEscalationService();
