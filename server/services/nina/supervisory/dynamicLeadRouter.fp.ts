/**
 * dynamicLeadRouter.fp.ts
 * White Caves Real Estate LLC — AI Nina Dynamic Routing & Escalation (AEG-042)
 *
 * Reassigns leads between specialized agents (e.g., cold campaign runner ->
 * senior closer) based on real-time intent spikes.
 */

import {
  SUPERVISORY_THRESHOLDS,
  type FrontlineAgentRole,
} from './supervisoryOrchestration.constants.js';

export interface LeadRoutingInput {
  leadId: string;
  currentRole: FrontlineAgentRole;
  microIntentScore: number;
  dealType: 'SALE' | 'LEASE';
  estimatedDealValueAed: number;
}

export interface LeadRoutingDecision {
  leadId: string;
  targetRole: FrontlineAgentRole;
  reassigned: boolean;
  reason: string;
}

/**
 * Pure FP router: upgrades lead assignment when intent spikes or deal value
 * warrants a senior closer.
 */
export function routeLeadDynamically(input: LeadRoutingInput): LeadRoutingDecision {
  if (
    input.estimatedDealValueAed >= SUPERVISORY_THRESHOLDS.HIGH_VALUE_DEAL_AED &&
    input.microIntentScore >= SUPERVISORY_THRESHOLDS.TAKEOVER_INTENT_SCORE
  ) {
    return {
      leadId: input.leadId,
      targetRole: 'NINA_EXECUTIVE',
      reassigned: input.currentRole !== 'NINA_EXECUTIVE',
      reason: 'High-value lead with critical intent spike routed to Nina Executive.',
    };
  }

  if (input.microIntentScore >= SUPERVISORY_THRESHOLDS.ESCALATE_CLOSER_INTENT_SCORE) {
    const targetRole: FrontlineAgentRole =
      input.dealType === 'LEASE' && input.estimatedDealValueAed < 500_000
        ? 'LEASING_BOT'
        : 'SENIOR_CLOSER';

    return {
      leadId: input.leadId,
      targetRole,
      reassigned: input.currentRole !== targetRole,
      reason: `Intent spike (${input.microIntentScore}) triggered escalation to ${targetRole}.`,
    };
  }

  return {
    leadId: input.leadId,
    targetRole: input.currentRole,
    reassigned: false,
    reason: 'Maintain current agent assignment.',
  };
}
