/**
 * dropOffForensics.fp.ts
 * White Caves Real Estate LLC — AI Nina Failure & Drop-Off Forensics (AEG-042)
 *
 * Connects Nina to SessionRecoveryService events and stalled campaign turns
 * to diagnose why a session disconnected, stalled, or was ignored.
 */

import type { RecoveryTier } from '../../whatsapp/recovery/sessionVault.fp.js';
import type { DropOffRootCause } from './learningPipeline.constants.js';

export interface DropOffForensicsInput {
  sessionId: string;
  recoveryTier?: RecoveryTier;
  consecutiveUnansweredOutbound: number;
  lastOutboundHourUtc?: number;
  repeatedTemplateCount: number;
  lastInboundBody?: string;
}

export interface DropOffDiagnosis {
  sessionId: string;
  rootCause: DropOffRootCause;
  confidence: number; // 0..100
  campaignRuleAdjustment: string;
}

/**
 * Pure FP forensics: diagnoses drop-off root cause and emits an actionable
 * campaign rule adjustment.
 */
export function diagnoseDropOff(input: DropOffForensicsInput): DropOffDiagnosis {
  if (
    input.recoveryTier === 'QUARANTINED_NEEDS_QR' ||
    input.recoveryTier === 'TIER_3_RESTORE_GOLDEN'
  ) {
    return {
      sessionId: input.sessionId,
      rootCause: 'SESSION_DISCONNECTED',
      confidence: 95,
      campaignRuleAdjustment:
        'Pause outbound queue on this SIM and reroute pending leads via healthy affinity SIM.',
    };
  }

  if (input.lastInboundBody && /\b(stop|unsubscribe|not\s+interested|wrong\s+number)\b/i.test(input.lastInboundBody)) {
    return {
      sessionId: input.sessionId,
      rootCause: 'OPT_OUT_TRIGGERED',
      confidence: 92,
      campaignRuleAdjustment: 'Add lead to global DNC suppression list immediately.',
    };
  }

  if (input.repeatedTemplateCount >= 2) {
    return {
      sessionId: input.sessionId,
      rootCause: 'REPETITIVE_TEMPLATE',
      confidence: 85,
      campaignRuleAdjustment:
        'Rotate message variation generator and block identical template family for 30 days.',
    };
  }

  if (
    input.lastOutboundHourUtc !== undefined &&
    (input.lastOutboundHourUtc < 5 || input.lastOutboundHourUtc > 18)
  ) {
    return {
      sessionId: input.sessionId,
      rootCause: 'BAD_TIMING',
      confidence: 78,
      campaignRuleAdjustment: 'Shift send window to 06:00-16:00 UTC (10:00-20:00 GST).',
    };
  }

  return {
    sessionId: input.sessionId,
    rootCause: 'UNRESOLVED_OBJECTION',
    confidence: input.consecutiveUnansweredOutbound >= 2 ? 75 : 60,
    campaignRuleAdjustment:
      'Escalate to Nina supervisory coaching to address price/cheque/service-charge objection.',
  };
}
