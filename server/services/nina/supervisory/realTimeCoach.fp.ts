/**
 * realTimeCoach.fp.ts
 * White Caves Real Estate LLC — AI Nina Real-Time Agent Coaching (AEG-042)
 *
 * Monitors live conversations handled by frontline bots (Linda, Dina, Yamina),
 * injecting silent prompts or taking over when a high-value negotiation hits
 * a critical threshold.
 */

import {
  SUPERVISORY_THRESHOLDS,
  type FrontlineAgentRole,
} from './supervisoryOrchestration.constants.js';

export interface LiveConversationSnapshot {
  leadId: string;
  currentAgentRole: FrontlineAgentRole;
  estimatedDealValueAed: number;
  microIntentScore: number; // 0..100
  unresolvedObjectionCount: number;
}

export type CoachingAction = 'OBSERVE_SILENTLY' | 'INJECT_SILENT_PROMPT' | 'NINA_EXECUTIVE_TAKEOVER';

export interface CoachingDirective {
  leadId: string;
  action: CoachingAction;
  silentPrompt?: string;
  reason: string;
}

/**
 * Pure FP evaluator: determines whether Nina observes, injects a silent prompt,
 * or executes an executive takeover.
 */
export function evaluateRealTimeCoaching(snapshot: LiveConversationSnapshot): CoachingDirective {
  const isHighValue = snapshot.estimatedDealValueAed >= SUPERVISORY_THRESHOLDS.HIGH_VALUE_DEAL_AED;

  if (
    isHighValue &&
    (snapshot.microIntentScore >= SUPERVISORY_THRESHOLDS.TAKEOVER_INTENT_SCORE ||
      snapshot.unresolvedObjectionCount >= 2)
  ) {
    return {
      leadId: snapshot.leadId,
      action: 'NINA_EXECUTIVE_TAKEOVER',
      reason: 'High-value negotiation reached critical intent/objection threshold.',
    };
  }

  if (
    snapshot.unresolvedObjectionCount >= 1 ||
    snapshot.microIntentScore >= SUPERVISORY_THRESHOLDS.SILENT_COACH_INTENT_SCORE
  ) {
    return {
      leadId: snapshot.leadId,
      action: 'INJECT_SILENT_PROMPT',
      silentPrompt:
        'Acknowledge the objection, anchor net yield / market comps, and propose a concrete viewing or Form F slot.',
      reason: 'Active intent or objection detected; coaching frontline bot silently.',
    };
  }

  return {
    leadId: snapshot.leadId,
    action: 'OBSERVE_SILENTLY',
    reason: 'Conversation within normal frontline parameters.',
  };
}
